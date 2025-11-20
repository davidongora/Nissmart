from django.apps import AppConfig
import logging


class ApiConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'api'

    def ready(self):
        """
        Register a post-migrate hook to ensure the minimal schema exists.

        Avoid doing DB work directly during app import/initialization because
        Django warns when database access happens too early (App registry
        not fully initialized or during manage.py migrate). Using
        post_migrate runs after migrations and avoids the runtime warning.
        """
        from django.db import connection
        from django.db.models.signals import post_migrate
        import sys

        logger = logging.getLogger('api.apps')
        logger.info('Registering post_migrate hook to ensure DB schema')

        def ensure_schema(sender, **kwargs):
            create_stmts = [
                """
                CREATE TABLE IF NOT EXISTS users (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT,
                    name VARCHAR(255) NOT NULL,
                    email VARCHAR(255) UNIQUE,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB;
                """,
                """
                CREATE TABLE IF NOT EXISTS accounts (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT,
                    user_id BIGINT UNIQUE NOT NULL,
                    balance DECIMAL(18,2) NOT NULL DEFAULT 0,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                ) ENGINE=InnoDB;
                """,
                """
                CREATE TABLE IF NOT EXISTS transactions (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT,
                    type VARCHAR(32) NOT NULL,
                    from_user BIGINT NULL,
                    to_user BIGINT NULL,
                    amount DECIMAL(18,2) NOT NULL,
                    status VARCHAR(32) NOT NULL,
                    metadata TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB;
                """,
                """
                CREATE TABLE IF NOT EXISTS withdrawals (
                    id BIGINT PRIMARY KEY AUTO_INCREMENT,
                    user_id BIGINT NOT NULL,
                    amount DECIMAL(18,2) NOT NULL,
                    status VARCHAR(32) NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                ) ENGINE=InnoDB;
                """,
            ]

            with connection.cursor() as cur:
                for s in create_stmts:
                    try:
                        cur.execute(s)
                    except Exception:
                        # If running on sqlite (dev), some syntax may fail — try sqlite-friendly fallback
                        try:
                            sqlite_fallback = s.replace('BIGINT PRIMARY KEY AUTO_INCREMENT', 'INTEGER PRIMARY KEY AUTOINCREMENT')
                            sqlite_fallback = sqlite_fallback.replace('DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP', 'DATETIME')
                            sqlite_fallback = sqlite_fallback.replace('ENGINE=InnoDB;', '')
                            cur.execute(sqlite_fallback)
                        except Exception as e:
                            logger.exception('Failed to create table: %s', e)

        # Connect handler. Use a dispatch_uid to avoid double-registration
        # if Django reloads the app in dev server.
        post_migrate.connect(ensure_schema, dispatch_uid='api.ensure_schema')

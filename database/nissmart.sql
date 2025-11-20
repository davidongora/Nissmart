-- Nissmart Database Schema (MySQL)
-- Prototype schema for micro-savings and payout platform
-- Run with: mysql -u root -p < nissmart.sql
CREATE DATABASE IF NOT EXISTS `nissmart` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `nissmart`;
-- Users table
CREATE TABLE IF NOT EXISTS `users` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `users_email_uq` (`email`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
-- Accounts / Wallets
CREATE TABLE IF NOT EXISTS `accounts` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `balance` DECIMAL(18, 2) NOT NULL DEFAULT '0.00',
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `accounts_user_uq` (`user_id`),
    KEY `accounts_balance_idx` (`balance`),
    CONSTRAINT `accounts_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
-- Transactions ledger
-- Each balance-changing operation (deposit, transfer, withdrawal) is recorded here
CREATE TABLE IF NOT EXISTS `transactions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `type` VARCHAR(32) NOT NULL,
    `from_user` BIGINT DEFAULT NULL,
    `to_user` BIGINT DEFAULT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `status` VARCHAR(32) NOT NULL,
    `metadata` JSON DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `transactions_from_idx` (`from_user`),
    KEY `transactions_to_idx` (`to_user`),
    CONSTRAINT `transactions_from_fk` FOREIGN KEY (`from_user`) REFERENCES `users` (`id`) ON DELETE
    SET NULL,
        CONSTRAINT `transactions_to_fk` FOREIGN KEY (`to_user`) REFERENCES `users` (`id`) ON DELETE
    SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
-- Withdrawals (external payout requests)
CREATE TABLE IF NOT EXISTS `withdrawals` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `status` VARCHAR(32) NOT NULL,
    `external_reference` VARCHAR(255) DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `withdrawals_user_idx` (`user_id`),
    CONSTRAINT `withdrawals_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
-- TransferRequests table (optional): stores pending transfer requests and idempotency
CREATE TABLE IF NOT EXISTS `transfer_requests` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `from_user` BIGINT NOT NULL,
    `to_user` BIGINT NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
    `idempotency_key` VARCHAR(255) DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `processed_at` TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (`id`),
    KEY `transfer_requests_from_idx` (`from_user`),
    KEY `transfer_requests_to_idx` (`to_user`),
    UNIQUE KEY `transfer_requests_idempotency_uq` (`idempotency_key`),
    CONSTRAINT `transfer_requests_from_fk` FOREIGN KEY (`from_user`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    CONSTRAINT `transfer_requests_to_fk` FOREIGN KEY (`to_user`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;


-- Idempotency keys table: stores responses for idempotent POST operations
CREATE TABLE IF NOT EXISTS `idempotency_keys` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(255) NOT NULL,
    `endpoint` VARCHAR(255) NOT NULL,
    `user_id` BIGINT DEFAULT NULL,
    `response_status` INT DEFAULT NULL,
    `response_body` LONGTEXT DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `expires_at` TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `idempotency_key_uq` (`key`),
    KEY `idempotency_user_idx` (`user_id`),
    CONSTRAINT `idempotency_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE
    SET NULL
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
-- views for the admin dashboard
DROP VIEW IF EXISTS `vw_system_summary`;
CREATE VIEW `vw_system_summary` AS
SELECT (
        SELECT COUNT(*)
        FROM users
    ) AS total_users,
    (
        SELECT IFNULL(SUM(balance), 0)
        FROM accounts
    ) AS total_value,
    (
        SELECT COUNT(*)
        FROM transactions
        WHERE type = 'transfer'
    ) AS total_transfers,
    (
        SELECT COUNT(*)
        FROM withdrawals
        WHERE status = 'completed'
    ) AS total_withdrawals;



INSERT INTO users (name, email)
VALUES ('Alice', 'alice@example.com'),
    ('Bob', 'bob@example.com'),
    ('Carol', 'carol@example.com');
INSERT INTO accounts (user_id, balance)
VALUES (1, 100.00),
    (2, 50.00),
    (3, 20.00);
INSERT INTO transactions (
        `type`,
        from_user,
        to_user,
        amount,
        status,
        metadata
    )
VALUES (
        'deposit',
        NULL,
        1,
        100.00,
        'completed',
        JSON_OBJECT('source', 'seed')
    ),
    (
        'deposit',
        NULL,
        2,
        50.00,
        'completed',
        JSON_OBJECT('source', 'seed')
    ),
    (
        'transfer',
        1,
        2,
        25.00,
        'completed',
        JSON_OBJECT('note', 'seed transfer from Alice to Bob')
    ),
    (
        'withdrawal',
        2,
        NULL,
        10.00,
        'completed',
        JSON_OBJECT('external', 'seed')
    );
INSERT INTO withdrawals (user_id, amount, status, external_reference)
VALUES (2, 10.00, 'completed', 'ext-seed-1');
INSERT INTO transfer_requests (
        from_user,
        to_user,
        amount,
        status,
        idempotency_key,
        processed_at
    )
VALUES (1, 3, 15.00, 'completed', 'seed-req-1', NOW());
INSERT INTO idempotency_keys (
        `key`,
        endpoint,
        user_id,
        response_status,
        response_body,
        expires_at
    )
VALUES (
        'seed-idem-1',
        '/api/transfer',
        1,
        200,
        '{"status":"ok"}',
        DATE_ADD(NOW(), INTERVAL 7 DAY)
    );

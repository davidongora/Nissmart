from django.urls import path
from . import views

urlpatterns = [
    path('users', views.users, name='users'),
    path('deposit', views.deposit, name='deposit'),
    path('transfer', views.transfer, name='transfer'),
    path('withdraw', views.withdraw, name='withdraw'),
    path('balance/<int:user_id>', views.get_balance, name='get_balance'),
    path('transactions/<int:user_id>', views.get_transactions, name='get_transactions'),
    path('admin/summary', views.admin_summary, name='admin_summary'),
    path('admin/transactions', views.admin_transactions, name='admin_transactions'),
]

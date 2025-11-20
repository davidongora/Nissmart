import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../services/api.service';
import { Router } from '@angular/router';

@Component({
    standalone: true,
    selector: 'app-admin-dashboard',
    imports: [CommonModule, FormsModule],
    template: `
    <div class="max-w-12xl mx-auto p-6">
      <h2 class="text-2xl font-semibold mb-4">Admin Dashboard</h2>
      <div class="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <div class="p-4 border rounded bg-white">
          <div class="text-sm text-gray-500">Total Users</div>
          <div class="text-xl font-medium">{{summary?.total_users}}</div>
        </div>
        <div class="p-4 border rounded bg-white">
          <div class="text-sm text-gray-500">Total Value</div>
          <div class="text-xl font-medium">{{summary?.total_value}}</div>
        </div>
        <div class="p-4 border rounded bg-white">
          <div class="text-sm text-gray-500">Total Transfers</div>
          <div class="text-xl font-medium">{{summary?.total_transfers}}</div>
        </div>
        <div class="p-4 border rounded bg-white">
          <div class="text-sm text-gray-500">Total Withdrawals</div>
          <div class="text-xl font-medium">{{summary?.total_withdrawals}}</div>
        </div>
      </div>

      <h3 class="text-lg font-medium mb-2">Recent Transactions</h3>
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <label class="text-sm flex items-center gap-2">
          <span class="hidden md:inline">From</span>
          <input type="date" [(ngModel)]="filterFrom" (ngModelChange)="updateFilteredTransactions()" class="border rounded px-2 py-1 w-36" />
        </label>
        <label class="text-sm flex items-center gap-2">
          <span class="hidden md:inline">To</span>
          <input type="date" [(ngModel)]="filterTo" (ngModelChange)="updateFilteredTransactions()" class="border rounded px-2 py-1 w-36" />
        </label>
        <label class="text-sm flex items-center gap-2">
          <span class="hidden md:inline">Type</span>
          <select class="border rounded px-2 py-1" [(ngModel)]="filterType" (ngModelChange)="updateFilteredTransactions()">
            <option value="">Any</option>
            <option value="deposit">Deposit</option>
            <option value="transfer">Transfer</option>
            <option value="withdrawal">Withdrawal</option>
          </select>
        </label>
      </div>

      <div class="overflow-x-auto bg-white border rounded">
        <table class="min-w-full text-sm">
          <thead class="bg-gray-50 text-left">
            <tr>
              <th class="px-4 py-2">ID</th>
              <th class="px-4 py-2">Type</th>
              <th class="px-4 py-2">Amount</th>
              <th class="px-4 py-2">Status</th>
              <th class="px-4 py-2">Users</th>
              <th class="px-4 py-2">When</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let t of pagedTransactions()" class="border-t">
              <td class="px-4 py-2">{{t.id}}</td>
              <td class="px-4 py-2">{{t.type}}</td>
              <td class="px-4 py-2">{{t.amount}}</td>
              <td class="px-4 py-2">{{t.status}}</td>
              <td class="px-4 py-2">{{t.from_user || '-'}} → {{t.to_user || '-'}}</td>
              <td class="px-4 py-2">{{t.created_at | date:'short' }} </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="flex flex-col md:flex-row md:justify-between items-center mt-3 gap-2">
        <div class="text-xs text-gray-600">Showing {{ (pagedTransactions() || []).length }} of {{ filteredTransactions.length }} transactions</div>
        <div class="flex items-center gap-2">
          <div class="text-sm">Page {{page}} / {{ getTotalPages() }}</div>
          <button class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed" (click)="prevPage()" [disabled]="page<=1">Previous</button>
          <button class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed" (click)="nextPage()" [disabled]="page>=getTotalPages()">Next</button>
        </div>
      </div>
    </div>
  `,
})
export class AdminDashboardComponent {
    summary: any = null;
    transactions: any[] = [];
    filterFrom: string | null = null;
    filterTo: string | null = null;
    filterType: string = '';
    page = 1;
    perPage = 10;
    filteredTransactions: any[] = [];

    constructor(private api: ApiService, private router: Router) {
        this.loadSummary();
        this.loadTransactions();

        this.api.events.subscribe((ev) => {
            if (['deposit', 'transfer', 'withdraw'].includes(ev.type)) {
                this.loadSummary();
                this.loadTransactions();
            }
        });
    }

    loadSummary() {
        this.api.adminSummary().subscribe((r: any) => this.summary = r, () => { });
    }

    loadTransactions() {
        this.api.adminTransactions().subscribe((r: any) => { this.transactions = r.transactions || []; this.page = 1; this.updateFilteredTransactions(); }, () => { });
    }

    updateFilteredTransactions() {
        this.page = 1;
        let txs = (this.transactions || []).slice();
        if (this.filterType) txs = txs.filter(t => t.type === this.filterType);
        if (this.filterFrom) {
            const d = new Date(this.filterFrom);
            txs = txs.filter(t => new Date(t.created_at) >= d);
        }
        if (this.filterTo) {
            const d = new Date(this.filterTo);
            d.setHours(23, 59, 59, 999);
            txs = txs.filter(t => new Date(t.created_at) <= d);
        }
        this.filteredTransactions = txs;
    }

    pagedTransactions() {
        const start = (this.page - 1) * this.perPage;
        return (this.filteredTransactions || []).slice(start, start + this.perPage);
    }

    getTotalPages() {
        const total = (this.filteredTransactions && this.filteredTransactions.length) || 0;
        return Math.max(1, Math.ceil(total / this.perPage));
    }

    prevPage() { if (this.page > 1) { this.page--; } }
    nextPage() { if (this.page < this.getTotalPages()) { this.page++; } }

}

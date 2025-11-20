import { Component, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../services/api.service';
import { ToastService } from '../services/toast.service';
import { Router } from '@angular/router';

@Component({
    standalone: true,
    selector: 'app-user-dashboard',
    imports: [CommonModule, FormsModule],
    template: `
    <div class="max-w-12xl mx-auto p-6">
      <div class="fixed top-4 right-4 z-50" *ngIf="toastMsg">
        <div class="px-4 py-2 rounded shadow text-white" [ngClass]="toastClass">{{toastMsg}}</div>
      </div>

      <div class="flex items-center justify-between mb-4">
        <h2 class="text-2xl font-semibold">User Dashboard</h2>
        <button class="bg-gray-800 text-white px-3 py-1 rounded mb-4 justify-end items-center" (click)="goToCreate()">Create User</button>

      </div>

      <div class="flex items-center gap-4 mb-4 justify-between">
        <label class="flex items-center gap-2">
          <span class="text-sm">Select User</span>
          <select class="border rounded px-2 py-1" [(ngModel)]="selectedUser" (change)="onUserChange()">
            <option *ngFor="let u of users" [value]="u.id">{{u.name}} (id:{{u.id}})</option>
          </select>
        </label>

        <div *ngIf="balance" class="ml-auto text-lg font-medium">Balance: <span class="text-green-600">{{balance}}</span></div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div class="mb-3 p-4 border rounded w-full">
          <canvas #txChart class="w-full h-36 block"></canvas>
          <div class="w-full h-24 flex items-end gap-1 mt-2">
            <div *ngFor="let d of chartData" class="bg-blue-500" [style.height.px]="d.height" style="flex:1"></div>
          </div>
        </div>

        <div class="w-full">
          <div class="grid grid-cols-1 gap-4">
            <div class="p-4 border rounded">
              <h4 class="font-medium">Deposit</h4>
              <div class="mt-2 flex gap-2">
                <input class="border rounded px-2 py-1 flex-1 min-w-0" type="number" [(ngModel)]="depositAmount" placeholder="amount" />
                <button class="bg-green-600 text-white px-3 py-1 rounded disabled:opacity-50 disabled:cursor-not-allowed" (click)="doDeposit()" [disabled]="depositLoading || !isPositive(depositAmount)">{{depositLoading ? '...' : 'Deposit'}}</button>
              </div>
              <div *ngIf="!isPositive(depositAmount)" class="text-xs text-gray-500 mt-1">Enter an amount greater than 0 to deposit.</div>
            </div>

            <div class="p-4 border rounded">
              <h4 class="font-medium">Transfer</h4>
              <div class="mt-2 flex gap-2">
                <select class="border rounded px-2 py-1 w-40 min-w-0" [(ngModel)]="transferTo">
                  <option *ngFor="let u of users" [ngValue]="u.id" [disabled]="u.id === selectedUser">{{u.name}} (id:{{u.id}})</option>
                </select>
                <input class="border rounded px-2 py-1 flex-1 min-w-0" type="number" [(ngModel)]="transferAmount" placeholder="amount" />
                <button class="bg-indigo-600 text-white px-3 py-1 rounded disabled:opacity-50 disabled:cursor-not-allowed" (click)="doTransfer()" [disabled]="transferLoading || !isPositive(transferAmount) || transferTo === selectedUser">{{transferLoading ? '...' : 'Send'}}</button>
              </div>
              <div *ngIf="transferTo === selectedUser" class="text-xs text-gray-500 mt-1">Cannot transfer to the same user.</div>
              <div *ngIf="!isPositive(transferAmount)" class="text-xs text-gray-500 mt-1">Enter an amount greater than 0 to transfer.</div>
            </div>

            <div class="p-4 border rounded">
              <h4 class="font-medium">Withdraw</h4>
              <div class="mt-2 flex gap-2">
                <input class="border rounded px-2 py-1 flex-1 min-w-0" type="number" [(ngModel)]="withdrawAmount" placeholder="amount" />
                <button class="bg-yellow-600 text-white px-3 py-1 rounded disabled:opacity-50 disabled:cursor-not-allowed" (click)="doWithdraw()" [disabled]="withdrawLoading || !isPositive(withdrawAmount) || !hasSufficientBalance(withdrawAmount)">{{withdrawLoading ? '...' : 'Withdraw'}}</button>
              </div>
              <div *ngIf="!isPositive(withdrawAmount)" class="text-xs text-gray-500 mt-1">Enter an amount greater than 0 to withdraw.</div>
              <div *ngIf="balance && !hasSufficientBalance(withdrawAmount)" class="text-xs text-red-500 mt-1">Insufficient balance for this withdrawal.</div>
            </div>
          </div>
        </div>
      </div>

      <div class="mb-4">
        <div class="flex justify-between items-start mb-3">
          <h3 class="text-lg font-medium mb-2">Transactions</h3>
          
        </div>

        <div class="flex items-center gap-3 mb-2">
          <button class="text-sm text-blue-600 underline" (click)="loadTransactions()">Refresh</button>
        </div>

        <div class="flex flex-wrap items-center gap-3 mb-2">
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

        <ul class="space-y-2">
          <li *ngFor="let t of pagedTransactions()" class="p-2 border rounded flex justify-between">
            <div>
              <div class="text-sm text-gray-600">[{{t.type}}] <span class="font-medium">{{t.amount}}</span></div>
              <div class="text-xs text-gray-500">{{t.created_at | date:'short'}}</div>
            </div>
            <div class="text-sm">{{t.status}}</div>
          </li>
        </ul>

        <div class="flex flex-col md:flex-row md:justify-between items-center mt-3 gap-2">
          <div class="text-xs text-gray-600">Showing {{ (pagedTransactions() || []).length }} of {{ filteredTransactions.length }} transactions</div>
          <div class="flex items-center gap-2">
            <div class="text-sm">Page {{page}} / {{ getTotalPages() }}</div>
            <button class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed" (click)="prevPage()" [disabled]="page<=1">Previous</button>
            <button class="px-3 py-1 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50 disabled:cursor-not-allowed" (click)="nextPage()" [disabled]="page>=getTotalPages()">Next</button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class UserDashboardComponent {
    users: any[] = [];
    selectedUser = 1;
    balance: any = null;
    depositAmount = 0;
    transferTo = 0;
    transferAmount = 0;
    withdrawAmount = 0;
    transactions: any[] = [];
    depositLoading = false;
    transferLoading = false;
    withdrawLoading = false;
    notice: string | null = null;
    // UI + toast state
    toastMsg: string | null = null;
    toastClass = '';

    // router for navigation
    // (create-user is a separate route)

    // filters / pagination / chart
    filterFrom: string | null = null;
    filterTo: string | null = null;
    filterType: string = '';
    page = 1;
    perPage = 10;
    filteredTransactions: any[] = [];
    chartData: Array<{ height: number }> = [];
    chartMaxAbs = 1;
    @ViewChild('txChart', { static: false }) txChart!: ElementRef<HTMLCanvasElement>;
    private chartInstance: any = null;

    constructor(private api: ApiService, private toast: ToastService, private router: Router) {
        // quick init - fetch admin summary to get total users and seed IDs
        this.api.adminSummary().subscribe((s: any) => {
            // no-op
        }, () => { });

        // Fetch users from backend
        this.api.getUsers().subscribe((r: any) => {
            this.users = r.users || [];
            if (this.users.length) {
                this.selectedUser = this.users[0].id;
                // set a sensible default transfer recipient (first user that isn't the selected one)
                const other = this.users.find(u => u.id !== this.selectedUser);
                this.transferTo = other ? other.id : this.users[0].id;
                this.refreshBalance();
            }
        }, () => {
            // fallback to seeds if API fails
            this.users = [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }, { id: 3, name: 'Carol' }];
            this.selectedUser = this.users[0].id;
            this.transferTo = this.users.find(u => u.id !== this.selectedUser)?.id || this.users[0].id;
            this.refreshBalance();
        });

        // subscribe to global API events to keep UI reactive
        this.api.events.subscribe((ev) => {
            if (ev.type === 'deposit' && ev.payload?.user_id == this.selectedUser) {
                this.refreshBalance();
                this.loadTransactions();
                this.showNotice('Deposit completed');
            }
            if (ev.type === 'transfer' && (ev.payload?.from_user == this.selectedUser || ev.payload?.to_user == this.selectedUser)) {
                this.refreshBalance();
                this.loadTransactions();
                this.showNotice('Transfer completed');
            }
            if (ev.type === 'withdraw' && ev.payload?.user_id == this.selectedUser) {
                this.refreshBalance();
                this.loadTransactions();
                this.showNotice('Withdrawal processed');
            }
        });

        this.loadTransactions();
        // listen to our ToastService for global toasts (only in browser)
        try {
            if (typeof window !== 'undefined' && this.toast && this.toast.toasts) {
                this.toast.toasts.subscribe(t => { this.showToast(t.message, t.type); });
            }
        } catch (e) {
            // in SSR contexts or when injection fails, skip toast subscription
            console.debug('Toast subscription skipped (SSR?):', e);
        }
    }

    goToCreate() { this.router.navigate(['/create-user']); }

    refreshBalance() {
        this.api.getBalance(this.selectedUser).subscribe((r: any) => { this.balance = r.balance; }, () => { });
    }

    doDeposit() {
        this.depositLoading = true;
        this.api.deposit(this.selectedUser, Number(this.depositAmount)).subscribe(() => { this.depositAmount = 0; this.depositLoading = false; this.refreshBalance(); }, () => { this.depositLoading = false; });
    }

    doTransfer() {
        this.transferLoading = true;
        this.api.transfer(this.selectedUser, Number(this.transferTo), Number(this.transferAmount)).subscribe(() => { this.transferAmount = 0; this.transferLoading = false; this.loadTransactions(); this.refreshBalance(); }, () => { this.transferLoading = false; });
    }

    doWithdraw() {
        this.withdrawLoading = true;
        this.api.withdraw(this.selectedUser, Number(this.withdrawAmount)).subscribe(() => { this.withdrawAmount = 0; this.withdrawLoading = false; this.refreshBalance(); this.loadTransactions(); }, () => { this.withdrawLoading = false; });
    }

    showNotice(msg: string) {
        this.notice = msg;
        setTimeout(() => this.notice = null, 3000);
    }

    loadTransactions() {
        this.api.getTransactions(this.selectedUser).subscribe((r: any) => { this.transactions = r.transactions || []; this.page = 1; this.updateFilteredTransactions(); }, () => { });
    }

    // Pagination helpers
    prevPage() { if (this.page > 1) { this.page--; this.updateFilteredTransactions(false); } }
    nextPage() {
        if (this.page < this.getTotalPages()) { this.page++; this.updateFilteredTransactions(false); }
    }

    updateFilteredTransactions(resetPage: boolean = true) {
        // reset to first page whenever filters change (default)
        if (resetPage) this.page = 1;
        // apply filters to full transactions array
        let txs = (this.transactions || []).slice();
        if (this.filterType) txs = txs.filter(t => t.type === this.filterType);
        if (this.filterFrom) {
            const d = new Date(this.filterFrom);
            txs = txs.filter(t => new Date(t.created_at) >= d);
        }
        if (this.filterTo) {
            const d = new Date(this.filterTo);
            // include the full day
            d.setHours(23, 59, 59, 999);
            txs = txs.filter(t => new Date(t.created_at) <= d);
        }
        this.filteredTransactions = txs;
        // compute chart data from the current page
        const start = (this.page - 1) * this.perPage;
        const pageItems = this.filteredTransactions.slice(start, start + this.perPage);
        // compute a max absolute value for scaling (avoid huge bars)
        const nums = pageItems.map(p => Math.abs(Number(p.amount || 0)) || 0);
        const maxAbs = nums.length ? Math.max(...nums) : 1;
        this.chartMaxAbs = Math.max(1, maxAbs);
        this.chartData = pageItems.map(p => {
            const v = Math.abs(Number(p.amount || 0)) || 0;
            const normalized = Math.round((v / this.chartMaxAbs) * 58);
            return { height: Math.max(2, Math.min(58, normalized)) };
        });
        // update visual chart
        setTimeout(() => this.updateChart(), 0);
    }

    onUserChange() {
        // when user selection changes, refresh balance and reload transactions immediately
        this.refreshBalance();
        this.loadTransactions();
    }

    pagedTransactions() {
        const start = (this.page - 1) * this.perPage;
        return (this.filteredTransactions || []).slice(start, start + this.perPage);
    }

    getTotalPages() {
        const total = (this.filteredTransactions && this.filteredTransactions.length) || 0;
        return Math.max(1, Math.ceil(total / this.perPage));
    }

    showToast(msg: string, type: 'info' | 'success' | 'error' = 'info') {
        this.toastMsg = msg;
        this.toastClass = type === 'success' ? 'bg-green-600' : (type === 'error' ? 'bg-red-600' : 'bg-gray-800');
        setTimeout(() => { this.toastMsg = null; }, 3000);
    }

    isPositive(v: any) { return Number(v) > 0; }
    hasSufficientBalance(amount: any) {
        if (!this.balance) return false;
        return Number(this.balance) >= Number(amount);
    }

    async updateChart() {
        // Only run chart logic in a browser environment
        if (typeof window === 'undefined') return;
        if (!this.txChart) return;
        const canvas = this.txChart.nativeElement;
        const pageItems = this.pagedTransactions();
        const labels = pageItems.map((_, i) => `#${i + 1}`);
        const data = pageItems.map(p => Number(p.amount || 0));
        const maxAbs = this.chartMaxAbs || Math.max(1, ...data.map(d => Math.abs(d)));
        let ChartLib: any = null;
        try {
            const mod = await import('chart.js/auto');
            ChartLib = (mod && (mod as any).default) ? (mod as any).default : mod;
        } catch (e) {
            console.debug('Failed to import chart.js locally:', e);
            return;
        }
        try {
            if (this.chartInstance) {
                this.chartInstance.data.labels = labels;
                this.chartInstance.data.datasets[0].data = data;
                // set suggested max so chart scales consistently without changing element height
                if (this.chartInstance.options && this.chartInstance.options.scales && this.chartInstance.options.scales.y) {
                    this.chartInstance.options.scales.y.beginAtZero = true;
                    this.chartInstance.options.scales.y.suggestedMax = Math.max(1, Math.ceil(maxAbs * 1.1));
                }
                this.chartInstance.update();
                return;
            }
            // @ts-ignore
            this.chartInstance = new ChartLib(canvas.getContext('2d'), {
                type: 'bar',
                data: { labels, datasets: [{ label: 'Amount', data, backgroundColor: '#3b82f6' }] },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        x: { display: false },
                        y: { display: false, beginAtZero: true, suggestedMax: Math.max(1, Math.ceil(maxAbs * 1.1)) }
                    },
                    plugins: { legend: { display: false } }
                }
            });
        } catch (e) {
            console.debug('Chart render failed:', e);
        }
    }
}

import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, Subject, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { ToastService } from './toast.service';

const API_ROOT = environment.apiRoot || 'http://localhost:8000/api';

@Injectable({ providedIn: 'root' })
export class ApiService {
    public events = new Subject<{ type: string; payload?: any }>();
    // Track in-flight idempotency keys per action so retries reuse the same key
    private inFlightKeys: Record<string, string> = {};

    private storagePrefix = 'nissmart.idem.';
    constructor(private http: HttpClient, private toast: ToastService) {

        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                Object.keys(window.localStorage).forEach(k => {
                    if (k.startsWith(this.storagePrefix)) {
                        const action = k.substring(this.storagePrefix.length);
                        this.inFlightKeys[action] = window.localStorage.getItem(k) || '';
                    }
                });
            }
        } catch (e) {
            console.debug('ApiService: localStorage unavailable', e);
        }
    }

    private persistKey(action: string, key: string) {
        this.inFlightKeys[action] = key;
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(this.storagePrefix + action, key);
            }
        } catch (e) { console.debug('ApiService.persistKey failed', e); }
    }

    private removePersistedKey(action: string) {
        delete this.inFlightKeys[action];
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem(this.storagePrefix + action);
            }
        } catch (e) { console.debug('ApiService.removePersistedKey failed', e); }
    }

    createUser(payload: { name: string; email?: string }) {
        return this.http.post(`${API_ROOT}/users`, payload);
    }

    deposit(user_id: number, amount: number) {
        const action = `deposit:${user_id}`;
        let key = this.inFlightKeys[action];
        if (!key) {
            key = `deposit-${user_id}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
            this.persistKey(action, key);
        }
        const headers = new HttpHeaders({ 'Idempotency-Key': key });
        return this.http.post(`${API_ROOT}/deposit`, { user_id, amount }, { headers }).pipe(
            tap((res: any) => {
                this.removePersistedKey(action);
                this.events.next({ type: 'deposit', payload: { user_id, amount, res } });
                this.toast.show('Deposit successful', 'success');
            }),
            catchError(err => {
                this.removePersistedKey(action);
                this.toast.show('Deposit failed', 'error');
                return throwError(() => err);
            })
        );
    }

    transfer(from_user: number, to_user: number, amount: number) {
        const action = `transfer:${from_user}:${to_user}:${amount}`;
        let key = this.inFlightKeys[action];
        if (!key) {
            key = `transfer-${from_user}-${to_user}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
            this.persistKey(action, key);
        }
        const headers = new HttpHeaders({ 'Idempotency-Key': key });
        return this.http.post(`${API_ROOT}/transfer`, { from_user, to_user, amount }, { headers }).pipe(
            tap((res: any) => {
                this.removePersistedKey(action);
                this.events.next({ type: 'transfer', payload: { from_user, to_user, amount, res } });
                this.toast.show('Transfer successful', 'success');
            }),
            catchError(err => {
                this.removePersistedKey(action);
                this.toast.show('Transfer failed', 'error');
                return throwError(() => err);
            })
        );
    }

    withdraw(user_id: number, amount: number) {
        const action = `withdraw:${user_id}:${amount}`;
        let key = this.inFlightKeys[action];
        if (!key) {
            key = `withdraw-${user_id}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
            this.persistKey(action, key);
        }
        const headers = new HttpHeaders({ 'Idempotency-Key': key });
        return this.http.post(`${API_ROOT}/withdraw`, { user_id, amount }, { headers }).pipe(
            tap((res: any) => {
                this.removePersistedKey(action);
                this.events.next({ type: 'withdraw', payload: { user_id, amount, res } });
                this.toast.show('Withdrawal successful', 'success');
            }),
            catchError(err => {
                this.removePersistedKey(action);
                this.toast.show('Withdrawal failed', 'error');
                return throwError(() => err);
            })
        );
    }

    getBalance(user_id: number) {
        return this.http.get(`${API_ROOT}/balance/${user_id}`);
    }

    getTransactions(user_id: number) {
        return this.http.get(`${API_ROOT}/transactions/${user_id}`);
    }

    getUsers() {
        return this.http.get(`${API_ROOT}/users`);
    }

    adminSummary() {
        return this.http.get(`${API_ROOT}/admin/summary`);
    }

    adminTransactions(type?: string, page = 1, per_page = 50) {
        const params: any = { page: String(page), per_page: String(per_page) };
        if (type) params.type = type;
        return this.http.get(`${API_ROOT}/admin/transactions`, { params });
    }
}

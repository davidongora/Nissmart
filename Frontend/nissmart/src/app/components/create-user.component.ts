import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../services/api.service';
import { ToastService } from '../services/toast.service';

@Component({
  standalone: true,
  selector: 'app-create-user',
  imports: [CommonModule, FormsModule],
  template: `
    <div class="max-w-2xl mx-auto p-6">
      <h2 class="text-xl font-semibold mb-4">Create User</h2>
      <div class="p-4 border rounded">
        <label class="block mb-2 text-sm">Name</label>
        <input class="border rounded px-2 py-1 w-full mb-3" [(ngModel)]="name" placeholder="Full name" />
        <label class="block mb-2 text-sm">Email (optional)</label>
        <input class="border rounded px-2 py-1 w-full mb-3" [(ngModel)]="email" placeholder="email@example.com" />
        <div class="flex gap-2">
          <button class="bg-gray-800 text-white px-3 py-1 rounded" (click)="onCreate()" [disabled]="loading || !name">{{loading ? 'Creating...' : 'Create'}}</button>
          <button class="px-3 py-1 rounded border" (click)="onCancel()">Cancel</button>
        </div>
      </div>
    </div>
  `,
})
export class CreateUserComponent {
  name = '';
  email = '';
  loading = false;

  constructor(private api: ApiService, private toast: ToastService, private router: Router) { }

  onCreate() {
    const n = (this.name || '').trim();
    if (!n) return;
    this.loading = true;
    this.api.createUser({ name: n, email: this.email || undefined }).subscribe(
      (res: any) => {
        this.loading = false;
        this.toast.show('User created', 'success');
        this.router.navigate(['/']);
      },
      (err) => {
        this.loading = false;
        this.toast.show('Failed to create user', 'error');
      }
    );
  }

  onCancel() { this.router.navigate(['/']); }
}

import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ToastService {
    private subject = new Subject<{ message: string; type?: 'info' | 'success' | 'error' }>();
    public toasts = this.subject.asObservable();

    show(message: string, type: 'info' | 'success' | 'error' = 'info') {
        this.subject.next({ message, type });
    }
}

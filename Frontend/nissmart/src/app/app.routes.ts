import { Routes } from '@angular/router';
import { UserDashboardComponent } from './components/user-dashboard.component';
import { AdminDashboardComponent } from './components/admin-dashboard.component';
import { CreateUserComponent } from './components/create-user.component';

export const routes: Routes = [
    { path: '', component: UserDashboardComponent },
    { path: 'admin', component: AdminDashboardComponent },
    { path: 'create-user', component: CreateUserComponent }
];

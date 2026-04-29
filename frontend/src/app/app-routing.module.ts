import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { RegisterComponent } from './components/register/register.component';
import { EventListComponent } from './components/event-list/event-list.component';
import { SeatSelectionComponent } from './components/seat-selection/seat-selection.component';
import { AdminDashboardComponent } from './components/admin-dashboard/admin-dashboard.component';
import { TicketQrComponent } from './components/ticket-qr/ticket-qr.component';
import { QrScannerComponent } from './components/qr-scanner/qr-scanner.component';
import { AuthGuard } from './guards/auth.guard';
import { AdminGuard } from './guards/admin.guard';

const routes: Routes = [
  { path: '', redirectTo: '/events', pathMatch: 'full' },
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'events', component: EventListComponent, canActivate: [AuthGuard] },
  { path: 'events/:id/seats', component: SeatSelectionComponent, canActivate: [AuthGuard] },
  { path: 'admin', component: AdminDashboardComponent, canActivate: [AuthGuard, AdminGuard] },
  { path: 'tickets/:id', component: TicketQrComponent, canActivate: [AuthGuard] },
  { path: 'scan', component: QrScannerComponent, canActivate: [AuthGuard] },
  { path: '**', redirectTo: '/events' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule {}

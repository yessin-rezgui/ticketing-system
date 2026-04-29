import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TicketService } from '../../services/ticket.service';
import { Ticket, BlockchainLog } from '../../models/models';

@Component({
  selector: 'app-ticket-qr',
  templateUrl: './ticket-qr.component.html',
  styleUrls: ['./ticket-qr.component.css']
})
export class TicketQrComponent implements OnInit {
  ticket: Ticket | null = null;
  qrCode = '';
  logs: BlockchainLog[] = [];
  loading = true;
  error = '';
  showLogs = false;
  logsLoading = false;
  ticketId!: number;

  constructor(
    private route: ActivatedRoute,
    private ticketService: TicketService
  ) {}

  ngOnInit(): void {
    this.ticketId = Number(this.route.snapshot.paramMap.get('id'));
    this.ticketService.getTicketQR(this.ticketId).subscribe({
      next: (res) => {
        this.ticket = res.ticket;
        this.qrCode = res.qr_code;
        this.loading = false;
      },
      error: (err) => {
        this.error = err?.error?.message ?? 'Failed to load ticket.';
        this.loading = false;
      }
    });
  }

  loadLogs(): void {
    this.showLogs = true;
    if (this.logs.length) return;
    this.logsLoading = true;
    this.ticketService.getBlockchainLogs(this.ticketId).subscribe({
      next: (logs) => {
        this.logs = logs;
        this.logsLoading = false;
      },
      error: () => { this.logsLoading = false; }
    });
  }

  formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }

  getStatusBadge(): string {
    switch (this.ticket?.status) {
      case 'VALID':     return 'badge badge-success';
      case 'USED':      return 'badge badge-info';
      case 'CANCELLED': return 'badge badge-danger';
      default:          return 'badge';
    }
  }
}

import { Component, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { EventService } from '../../services/event.service';
import { TicketService } from '../../services/ticket.service';
import { SocketService } from '../../services/socket.service';
import { AuthService } from '../../services/auth.service';
import { Event, Seat, SeatUpdateEvent } from '../../models/models';

@Component({
  selector: 'app-seat-selection',
  templateUrl: './seat-selection.component.html',
  styleUrls: ['./seat-selection.component.css']
})
export class SeatSelectionComponent implements OnInit, OnDestroy {
  event: Event | null = null;
  seats: Seat[] = [];
  selectedSeat: Seat | null = null;
  loading = true;
  purchasing = false;
  error = '';
  successQr = '';
  purchasedTicketId: number | null = null;
  eventId!: number;
  private socketSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private eventService: EventService,
    private ticketService: TicketService,
    private socketService: SocketService,
    private authService: AuthService
  ) {}

  ngOnInit(): void {
    this.eventId = Number(this.route.snapshot.paramMap.get('id'));
    this.loadData();
  }

  private loadData(): void {
    this.eventService.getEvent(this.eventId).subscribe({
      next: (event) => { this.event = event; },
      error: () => { this.error = 'Failed to load event.'; }
    });

    this.eventService.getSeats(this.eventId).subscribe({
      next: (seats) => {
        this.seats = seats;
        this.loading = false;
        this.initSocket();
      },
      error: () => {
        this.error = 'Failed to load seats.';
        this.loading = false;
      }
    });
  }

  private initSocket(): void {
    const token = this.authService.getToken() ?? '';
    this.socketService.connect(token);
    this.socketService.joinEventRoom(this.eventId);

    this.socketSub = this.socketService.onSeatUpdated().subscribe((upd: SeatUpdateEvent) => {
      if (upd.eventId !== this.eventId) return;
      const seat = this.seats.find(s => s.id === upd.seatId);
      if (seat) {
        seat.status = upd.status;
        // Deselect if another user grabbed our selected seat
        if (this.selectedSeat?.id === upd.seatId && upd.status !== 'AVAILABLE') {
          this.selectedSeat = null;
        }
      }
    });
  }

  selectSeat(seat: Seat): void {
    if (seat.status !== 'AVAILABLE') return;
    this.selectedSeat = this.selectedSeat?.id === seat.id ? null : seat;
  }

  getSeatClass(seat: Seat): string {
    if (this.selectedSeat?.id === seat.id) return 'seat seat-selected';
    switch (seat.status) {
      case 'AVAILABLE': return 'seat seat-available';
      case 'SOLD':      return 'seat seat-sold';
      case 'RESERVED':  return 'seat seat-reserved';
      default:          return 'seat';
    }
  }

  purchase(): void {
    if (!this.selectedSeat) return;
    this.purchasing = true;
    this.error = '';

    this.ticketService.purchaseTicket(this.selectedSeat.id).subscribe({
      next: (res) => {
        this.successQr = res.qr_code;
        this.purchasedTicketId = res.ticket.id;
        const seat = this.seats.find(s => s.id === this.selectedSeat?.id);
        if (seat) seat.status = 'SOLD';
        this.selectedSeat = null;
        this.purchasing = false;
      },
      error: (err) => {
        this.error = err?.error?.message ?? 'Purchase failed. Please try again.';
        this.purchasing = false;
      }
    });
  }

  viewTicket(): void {
    if (this.purchasedTicketId) {
      this.router.navigate(['/tickets', this.purchasedTicketId]);
    }
  }

  ngOnDestroy(): void {
    this.socketSub?.unsubscribe();
    this.socketService.leaveEventRoom(this.eventId);
  }
}

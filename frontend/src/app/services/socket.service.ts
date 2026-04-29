import { Injectable, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { environment } from '../../environments/environment';
import { SeatUpdateEvent } from '../models/models';
import { io, Socket } from 'socket.io-client';

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private socket: Socket | null = null;
  private seatUpdated$ = new Subject<SeatUpdateEvent>();

  connect(token: string): void {
    if (this.socket?.connected) return;

    const url = environment.socketUrl || window.location.origin;
    this.socket = io(url, {
      auth: { token },
      transports: ['websocket', 'polling']
    });

    this.socket.on('seat_updated', (data: SeatUpdateEvent) => {
      this.seatUpdated$.next(data);
    });

    this.socket.on('connect_error', (err: Error) => {
      console.warn('Socket connection error:', err.message);
    });
  }

  joinEventRoom(eventId: number): void {
    this.socket?.emit('join_event', { eventId });
  }

  leaveEventRoom(eventId: number): void {
    this.socket?.emit('leave_event', { eventId });
  }

  onSeatUpdated(): Observable<SeatUpdateEvent> {
    return this.seatUpdated$.asObservable();
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}

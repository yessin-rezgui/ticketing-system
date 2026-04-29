import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Ticket, BlockchainLog } from '../models/models';

export interface PurchaseResponse {
  ticket: Ticket;
  qr_code: string;
}

export interface ValidateResponse {
  valid: boolean;
  message: string;
  ticket?: Ticket;
}

@Injectable({ providedIn: 'root' })
export class TicketService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  purchaseTicket(seatId: number): Observable<PurchaseResponse> {
    return this.http.post<PurchaseResponse>(`${this.base}/tickets/purchase`, { seat_id: seatId });
  }

  getMyTickets(): Observable<Ticket[]> {
    return this.http.get<Ticket[]>(`${this.base}/tickets/my`);
  }

  getTicketQR(ticketId: number): Observable<{ qr_code: string; ticket: Ticket }> {
    return this.http.get<{ qr_code: string; ticket: Ticket }>(`${this.base}/tickets/${ticketId}/qr`);
  }

  validateTicket(ticketId: number): Observable<ValidateResponse> {
    return this.http.post<ValidateResponse>(`${this.base}/tickets/${ticketId}/validate`, {});
  }

  getBlockchainLogs(ticketId: number): Observable<BlockchainLog[]> {
    return this.http.get<BlockchainLog[]>(`${this.base}/tickets/${ticketId}/blockchain`);
  }
}

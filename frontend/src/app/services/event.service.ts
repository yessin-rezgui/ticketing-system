import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Event, Seat } from '../models/models';

@Injectable({ providedIn: 'root' })
export class EventService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getEvents(): Observable<Event[]> {
    return this.http.get<Event[]>(`${this.base}/events`);
  }

  getEvent(id: number): Observable<Event> {
    return this.http.get<Event>(`${this.base}/events/${id}`);
  }

  createEvent(data: Partial<Event>): Observable<Event> {
    return this.http.post<Event>(`${this.base}/events`, data);
  }

  deleteEvent(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/events/${id}`);
  }

  getSeats(eventId: number): Observable<Seat[]> {
    return this.http.get<Seat[]>(`${this.base}/events/${eventId}/seats`);
  }
}

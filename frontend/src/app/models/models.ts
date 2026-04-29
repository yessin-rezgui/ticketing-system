export interface User {
  id: number;
  username: string;
  role: 'USER' | 'ADMIN';
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Event {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
  capacity: number;
  available_seats?: number;
}

export interface Seat {
  id: number;
  event_id: number;
  seat_number: string;
  status: 'AVAILABLE' | 'SOLD' | 'RESERVED';
}

export interface Ticket {
  id: number;
  user_id: number;
  seat_id: number;
  event_id: number;
  status: 'VALID' | 'USED' | 'CANCELLED';
  qr_code?: string;
  created_at: string;
  seat?: Seat;
  event?: Event;
}

export interface BlockchainLog {
  id: number;
  ticket_id: number;
  action: string;
  timestamp: string;
  hash: string;
}

export interface ApiError {
  message: string;
  error?: string;
}

export interface SeatUpdateEvent {
  seatId: number;
  eventId: number;
  status: 'AVAILABLE' | 'SOLD' | 'RESERVED';
}

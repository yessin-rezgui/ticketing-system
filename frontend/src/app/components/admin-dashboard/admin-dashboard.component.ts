import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { EventService } from '../../services/event.service';
import { Event } from '../../models/models';

@Component({
  selector: 'app-admin-dashboard',
  templateUrl: './admin-dashboard.component.html',
  styleUrls: ['./admin-dashboard.component.css']
})
export class AdminDashboardComponent implements OnInit {
  events: Event[] = [];
  loadingEvents = true;
  createForm: FormGroup;
  creating = false;
  createError = '';
  createSuccess = '';
  deleteError = '';
  deletingId: number | null = null;

  constructor(private fb: FormBuilder, private eventService: EventService) {
    this.createForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(3)]],
      start_time: ['', Validators.required],
      end_time: ['', Validators.required],
      capacity: [50, [Validators.required, Validators.min(1), Validators.max(10000)]]
    });
  }

  ngOnInit(): void {
    this.loadEvents();
  }

  loadEvents(): void {
    this.loadingEvents = true;
    this.eventService.getEvents().subscribe({
      next: (events) => {
        this.events = events;
        this.loadingEvents = false;
      },
      error: () => { this.loadingEvents = false; }
    });
  }

  createEvent(): void {
    if (this.createForm.invalid) return;
    this.creating = true;
    this.createError = '';
    this.createSuccess = '';

    const val = this.createForm.value as {
      name: string;
      start_time: string;
      end_time: string;
      capacity: number;
    };

    this.eventService.createEvent(val).subscribe({
      next: (event) => {
        this.events.unshift(event);
        this.createSuccess = `Event "${event.name}" created successfully!`;
        this.createForm.reset({ capacity: 50 });
        this.creating = false;
      },
      error: (err) => {
        this.createError = err?.error?.message ?? 'Failed to create event.';
        this.creating = false;
      }
    });
  }

  deleteEvent(id: number): void {
    if (!confirm('Are you sure you want to delete this event?')) return;
    this.deletingId = id;
    this.deleteError = '';

    this.eventService.deleteEvent(id).subscribe({
      next: () => {
        this.events = this.events.filter(e => e.id !== id);
        this.deletingId = null;
      },
      error: (err) => {
        this.deleteError = err?.error?.message ?? 'Failed to delete event.';
        this.deletingId = null;
      }
    });
  }

  formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  }
}

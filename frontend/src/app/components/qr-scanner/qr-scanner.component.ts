import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  ElementRef,
  NgZone
} from '@angular/core';
import jsQR from 'jsqr';
import { TicketService, ValidateResponse } from '../../services/ticket.service';

@Component({
  selector: 'app-qr-scanner',
  templateUrl: './qr-scanner.component.html',
  styleUrls: ['./qr-scanner.component.css']
})
export class QrScannerComponent implements OnInit, OnDestroy {
  @ViewChild('videoEl', { static: true }) videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasEl', { static: true }) canvasRef!: ElementRef<HTMLCanvasElement>;

  scanning = false;
  cameraError = '';
  detectedCode = '';
  validating = false;
  result: ValidateResponse | null = null;
  resultError = '';

  private stream: MediaStream | null = null;
  private animationId: number | null = null;

  constructor(private ticketService: TicketService, private zone: NgZone) {}

  ngOnInit(): void {
    this.startCamera();
  }

  startCamera(): void {
    this.cameraError = '';
    this.result = null;
    this.detectedCode = '';

    if (!navigator.mediaDevices?.getUserMedia) {
      this.cameraError = 'Camera API is not supported in this browser.';
      return;
    }

    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      .then(stream => {
        this.stream = stream;
        const video = this.videoRef.nativeElement;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        video.play().then(() => {
          this.scanning = true;
          this.scanLoop();
        }).catch(err => {
          this.zone.run(() => { this.cameraError = 'Could not start video: ' + String(err); });
        });
      })
      .catch(err => {
        this.zone.run(() => {
          this.cameraError = 'Camera access denied or unavailable: ' + String(err);
        });
      });
  }

  private scanLoop(): void {
    const video = this.videoRef.nativeElement;
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tick = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width  = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert'
        });
        if (code?.data && code.data !== this.detectedCode) {
          this.zone.run(() => this.onCodeDetected(code.data));
          return; // pause scanning until result
        }
      }
      this.animationId = requestAnimationFrame(tick);
    };

    this.animationId = requestAnimationFrame(tick);
  }

  private onCodeDetected(data: string): void {
    this.detectedCode = data;
    this.validating = true;
    this.result = null;
    this.resultError = '';

    // Try to extract numeric ticket ID from the QR data
    const ticketId = parseInt(data, 10);
    if (isNaN(ticketId)) {
      this.resultError = `Invalid QR code data: "${data}"`;
      this.validating = false;
      return;
    }

    this.ticketService.validateTicket(ticketId).subscribe({
      next: (res) => {
        this.result = res;
        this.validating = false;
      },
      error: (err) => {
        this.resultError = err?.error?.message ?? 'Validation failed.';
        this.validating = false;
      }
    });
  }

  scanAgain(): void {
    this.detectedCode = '';
    this.result = null;
    this.resultError = '';
    this.scanLoop();
  }

  stopCamera(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.scanning = false;
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }
}

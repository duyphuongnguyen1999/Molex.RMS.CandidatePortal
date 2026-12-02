import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom, timeout, TimeoutError } from "rxjs";
import { BrowserQRCodeReader, IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { environment } from "../environments/environment";
import {
  CandidateSubmission,
  CitizenData,
  GoogleIdentity,
} from "./models/candidate";
import { parseCitizenQr } from "./utils/citizen-qr";

type ScanTab = "camera" | "upload";
type SubmitState = "idle" | "submitting" | "success" | "error";

interface GoogleCredentialResponse {
  credential: string;
}

interface SubmitCandidateResponse {
  ok: boolean;
  requestId: string;
}

interface GoogleJwtPayload {
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  exp?: number;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }): void;
          renderButton(
            parent: HTMLElement,
            options: Record<string, string | number | boolean>,
          ): void;
          disableAutoSelect(): void;
        };
      };
    };
  }
}

@Component({
  selector: "app-root",
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: "./app.html",
  styleUrl: "./app.scss",
})
export class AppComponent implements AfterViewInit, OnDestroy {
  @ViewChild("googleButton") private googleButton?: ElementRef<HTMLDivElement>;
  @ViewChild("cameraPreview")
  private cameraPreview?: ElementRef<HTMLVideoElement>;
  @ViewChild("fileInput") private fileInput?: ElementRef<HTMLInputElement>;

  readonly steps = [
    {
      number: 1,
      short: "Thông tin cần biết",
      title: "Thông tin cần biết & Điều khoản thu thập thông tin",
    },
    { number: 2, short: "Xác thực Email", title: "Xác thực email" },
    { number: 3, short: "Thông tin cá nhân", title: "Lấy thông tin CCCD" },
    { number: 4, short: "Xác nhận", title: "Xác nhận thông tin" },
  ] as const;

  currentStep = 1;
  consentAccepted = false;
  consentAcceptedAt = "";
  identity: GoogleIdentity | null = null;
  idToken = "";
  authError = "";
  googleLoading = true;

  scanTab: ScanTab = "camera";
  isCameraRunning = false;
  isScanningImage = false;
  scanError = "";
  citizen: CitizenData | null = null;
  phone = "";

  submitState: SubmitState = "idle";
  submitError = "";

  private requestId = crypto.randomUUID();

  private readonly qrHints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]],
  ]);
  private qrReader = new BrowserQRCodeReader(this.qrHints, {
    delayBetweenScanAttempts: 200,
  });
  private scannerControls?: IScannerControls;
  private qrAccepted = false;

  private googleInitialized = false;
  private googleButtonRendered = false;
  private googlePoll?: number;

  constructor(
    private readonly http: HttpClient,
    private readonly zone: NgZone,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngAfterViewInit(): void {
    this.initializeGoogleWhenReady();
  }

  ngOnDestroy(): void {
    if (this.googlePoll) window.clearInterval(this.googlePoll);
    this.stopCamera();
  }

  get maxAccessibleStep(): number {
    if (this.citizen) return 4;
    if (this.identity) return 3;
    if (this.consentAcceptedAt) return 2;
    return 1;
  }

  get phoneIsValid(): boolean {
    return /^(?:\+[1-9]\d{8,14}|0\d{9,10})$/.test(this.phone.trim());
  }

  canOpenStep(step: number): boolean {
    return step <= this.maxAccessibleStep;
  }

  openStep(step: number): void {
    if (!this.canOpenStep(step) || this.submitState === "success") return;
    if (this.currentStep === 3 && step !== 3) this.stopCamera();
    this.currentStep = step;
    if (step === 2) this.queueGoogleButtonRender();
  }

  continueFromConsent(): void {
    if (!this.consentAccepted) return;
    this.consentAcceptedAt = new Date().toISOString();
    this.currentStep = 2;
    this.queueGoogleButtonRender();
  }

  continueFromIdentity(): void {
    if (!this.identity || !this.idToken) return;
    this.currentStep = 3;
  }

  selectScanTab(tab: ScanTab): void {
    if (this.scanTab === tab) return;
    this.stopCamera();
    this.scanTab = tab;
    this.scanError = "";
  }

  async startCamera(): Promise<void> {
    this.scanError = "";
    this.qrAccepted = false;
    const video = this.cameraPreview?.nativeElement;
    if (!video) return;

    try {
      this.stopCamera();
      this.scannerControls = await this.qrReader.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        video,
        (result) => {
          if (!result || this.qrAccepted) return;
          this.zone.run(() => {
            this.acceptQrValue(result.getText());
          });
        },
      );
      this.isCameraRunning = true;
      this.changeDetector.detectChanges();
    } catch (error: unknown) {
      this.isCameraRunning = false;
      this.scanError = this.describeCameraError(error);
      this.changeDetector.detectChanges();
    }
  }

  stopCamera(): void {
    this.scannerControls?.stop();
    this.scannerControls = undefined;
    this.isCameraRunning = false;
  }

  chooseQrImage(): void {
    this.fileInput?.nativeElement.click();
  }

  async scanImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    this.scanError = "";
    this.qrAccepted = false;
    this.isScanningImage = true;
    const imageUrl = URL.createObjectURL(file);

    try {
      const result = await this.qrReader.decodeFromImageUrl(imageUrl);
      this.acceptQrValue(result.getText());
    } catch {
      this.scanError =
        "Không tìm thấy mã QR hợp lệ trong ảnh. Hãy chọn ảnh rõ, đủ sáng và không bị cắt góc.";
    } finally {
      URL.revokeObjectURL(imageUrl);
      this.isScanningImage = false;
    }
  }

  clearCitizen(): void {
    this.stopCamera();
    this.citizen = null;
    this.scanError = "";
    this.qrAccepted = false;
    this.submitState = "idle";
  }

  continueToConfirmation(): void {
    if (!this.citizen) return;
    this.stopCamera();
    this.currentStep = 4;
  }

  async submit(): Promise<void> {
    if (
      !this.citizen ||
      !this.identity ||
      !this.idToken ||
      !this.phoneIsValid ||
      this.submitState === "submitting"
    ) {
      return;
    }

    const payload: CandidateSubmission = {
      requestId: this.requestId,
      idToken: this.idToken,
      phone: this.phone.trim(),
      citizen: this.citizen,
      consent: {
        version: environment.consentVersion,
        acceptedAt: this.consentAcceptedAt,
      },
    };

    this.submitState = "submitting";
    this.submitError = "";
    this.changeDetector.detectChanges();

    try {
      const response = await firstValueFrom(
        this.http
          .post<SubmitCandidateResponse>(
            environment.submitCandidateUrl,
            payload,
            {
              headers: {
                "Content-Type": "application/json",
              },
            },
          )
          .pipe(timeout(30000)),
      );

      if (!response?.ok || !response.requestId) {
        throw new Error("Máy chủ trả về phản hồi không hợp lệ.");
      }
      this.zone.run(() => {
        this.submitState = "success";
        this.submitError = "";
        this.stopCamera();
        this.changeDetector.detectChanges();
      });
    } catch (error: unknown) {
      console.error("Submit candidate failed:", error);
      this.zone.run(() => {
        this.submitState = "error";
        this.submitError = this.describeSubmitError(error);
        this.changeDetector.detectChanges();
      });
    }
  }

  signOut(): void {
    window.google?.accounts.id.disableAutoSelect();
    this.stopCamera();
    this.identity = null;
    this.idToken = "";
    this.citizen = null;
    this.phone = "";
    this.scanError = "";
    this.qrAccepted = false;
    this.submitState = "idle";
    this.currentStep = this.consentAcceptedAt ? 2 : 1;
    this.googleButtonRendered = false;
    this.queueGoogleButtonRender();
  }

  formatDate(value: string): string {
    const [year, month, day] = value.split("-");
    return `${day}/${month}/${year}`;
  }

  private acceptQrValue(rawValue: string): void {
    if (this.qrAccepted) return;
    try {
      const citizen = parseCitizenQr(rawValue);
      this.qrAccepted = true;
      this.citizen = citizen;
      this.scanError = "";
      this.stopCamera();
      this.changeDetector.detectChanges();
    } catch (error: unknown) {
      this.scanError =
        error instanceof Error
          ? error.message
          : "Mã QR không phải QR CCCD hợp lệ.";
      this.changeDetector.detectChanges();
    }
  }

  private initializeGoogleWhenReady(): void {
    let attempts = 0;
    this.googlePoll = window.setInterval(() => {
      attempts += 1;
      if (window.google?.accounts.id) {
        window.clearInterval(this.googlePoll);
        this.googlePoll = undefined;
        this.initializeGoogle();
      } else if (attempts >= 50) {
        window.clearInterval(this.googlePoll);
        this.googlePoll = undefined;
        this.googleLoading = false;
        this.authError =
          "Không tải được dịch vụ đăng nhập Google. Hãy kiểm tra kết nối và tải lại trang.";
        this.changeDetector.detectChanges();
      }
    }, 200);
  }

  private initializeGoogle(): void {
    if (this.googleInitialized || !window.google) return;

    window.google.accounts.id.initialize({
      client_id: environment.googleClientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      callback: (response: GoogleCredentialResponse) => {
        this.zone.run(() => {
          try {
            const payload = this.decodeGoogleCredential(response.credential);
            this.idToken = response.credential;
            this.identity = {
              email: payload.email!,
              name: payload.name,
              picture: payload.picture,
            };
            this.authError = "";
            this.googleLoading = false;
            this.changeDetector.detectChanges();
          } catch (error: unknown) {
            this.idToken = "";
            this.identity = null;
            this.authError =
              error instanceof Error
                ? error.message
                : "Không thể xác thực email Google.";
          }
        });
      },
    });

    this.googleInitialized = true;
    this.googleLoading = false;
    this.queueGoogleButtonRender();
  }

  private queueGoogleButtonRender(): void {
    window.setTimeout(() => this.renderGoogleButton(), 0);
  }

  private renderGoogleButton(): void {
    const target = this.googleButton?.nativeElement;
    if (
      !target ||
      !this.googleInitialized ||
      this.googleButtonRendered ||
      !window.google
    )
      return;

    target.replaceChildren();
    window.google.accounts.id.renderButton(target, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      logo_alignment: "left",
      width: Math.min(360, Math.max(260, target.clientWidth || 320)),
    });
    this.googleButtonRendered = true;
  }

  private decodeGoogleCredential(token: string): GoogleJwtPayload {
    const parts = token.split(".");
    if (parts.length !== 3)
      throw new Error("Google trả về thông tin xác thực không hợp lệ.");

    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), (character) =>
      character.charCodeAt(0),
    );
    const payload = JSON.parse(
      new TextDecoder().decode(bytes),
    ) as GoogleJwtPayload;

    if (!payload.email || payload.email_verified !== true) {
      throw new Error("Google chưa xác minh địa chỉ email này.");
    }
    if (typeof payload.exp === "number" && payload.exp * 1000 <= Date.now()) {
      throw new Error("Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.");
    }
    return payload;
  }

  private describeCameraError(error: unknown): string {
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      return "Bạn chưa cho phép sử dụng camera. Hãy cấp quyền camera hoặc chuyển sang tab Chọn ảnh QR.";
    }
    if (error instanceof DOMException && error.name === "NotFoundError") {
      return "Không tìm thấy camera trên thiết bị. Hãy chuyển sang tab Chọn ảnh QR.";
    }
    return "Không thể mở camera. Hãy thử lại hoặc chọn ảnh QR từ thiết bị.";
  }

  private describeSubmitError(error: unknown): string {
    if (error instanceof TimeoutError) {
      return "Máy chủ phản hồi quá lâu. Thông tin có thể đã được ghi nhận. Vui lòng kiểm tra trước khi gửi lại.";
    }

    if (
      error instanceof Error &&
      error.message === "Máy chủ trả về phản hồi không hợp lệ."
    ) {
      return error.message;
    }

    if (error instanceof HttpErrorResponse) {
      const message =
        typeof error.error?.error === "string" ? error.error.error : "";

      if (message) return message;

      if (error.status === 0) {
        return "Không nhận được phản hồi từ máy chủ. Hãy kiểm tra kết nối và thử lại.";
      }

      if (error.status === 401) {
        return "Phiên xác thực đã hết hạn. Vui lòng đăng nhập Google lại.";
      }
    }

    return "Chưa thể gửi thông tin. Hãy thử lại sau ít phút.";
  }
}

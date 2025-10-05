import { VoiceEnrollmentService } from './voice-enrollment';
import { VoiceVerificationService } from './voice-verification';
import { VoiceUtils } from '../utils/voice-utils';
import {
  VoiceAPIConfig,
  VoiceEnrollmentRequest,
  VoiceVerificationRequest,
  VoiceEnrollmentResponse,
  VoiceVerificationResponse,
  VoiceAPIError,
} from '../types/voice-api';

export class VoiceAPIClient {
  private enrollmentService: VoiceEnrollmentService;
  private verificationService: VoiceVerificationService;
  private config: VoiceAPIConfig;

  constructor(config: VoiceAPIConfig) {
    this.config = config;
    this.enrollmentService = new VoiceEnrollmentService(config);
    this.verificationService = new VoiceVerificationService(config);
  }

  async enroll(request: VoiceEnrollmentRequest): Promise<VoiceEnrollmentResponse> {
    try {
      console.log(`[VoiceAPIClient] Starting enrollment for external_id: ${request.external_id}`);
      const startTime = Date.now();

      const response = await this.enrollmentService.enroll(request);

      const duration = Date.now() - startTime;
      console.log(`[VoiceAPIClient] Enrollment completed in ${duration}ms for external_id: ${request.external_id}`);

      return response;
    } catch (error) {
      console.error(`[VoiceAPIClient] Enrollment failed for external_id: ${request.external_id}`, error);
      throw error;
    }
  }

  async enrollFromAudioUri(
    audioUri: string,
    externalId: string,
    options: {
      deviceFingerprint?: string;
      deviceType?: number;
      language?: string;
    } = {}
  ): Promise<VoiceEnrollmentResponse> {
    try {
      console.log(`[VoiceAPIClient] Converting audio URI to base64 for enrollment`);

      // Convert audio URI to base64
      const base64Audio = await VoiceUtils.convertAudioUriToBase64(audioUri);

      const request: VoiceEnrollmentRequest = {
        voice_data: base64Audio,
        request_uuid: VoiceUtils.generateRequestUUID(),
        external_id: externalId,
        device_fingerprint: options.deviceFingerprint || VoiceUtils.generateDeviceFingerprint(),
        device_type: options.deviceType || VoiceUtils.getDeviceType(),
        language: options.language || VoiceUtils.detectLanguage(),
      };

      return await this.enroll(request);
    } catch (error) {
      console.error(`[VoiceAPIClient] Enrollment from audio URI failed:`, error);
      throw error;
    }
  }

  async verify(request: VoiceVerificationRequest): Promise<VoiceVerificationResponse> {
    try {
      console.log(`[VoiceAPIClient] Starting verification for request_uuid: ${request.request_uuid}`);
      const startTime = Date.now();

      const response = await this.verificationService.verify(request);

      const duration = Date.now() - startTime;
      const result = response.data;

      if (result) {
        console.log(`[VoiceAPIClient] Verification completed in ${duration}ms:`, {
          request_uuid: request.request_uuid,
          is_match: result.is_match,
          match_score: result.match_score,
          confidence_level: result.confidence_level,
        });
      }

      return response;
    } catch (error) {
      console.error(`[VoiceAPIClient] Verification failed for request_uuid: ${request.request_uuid}`, error);
      throw error;
    }
  }

  async verifyFromAudioUri(
    audioUri: string,
    externalId?: string,
    options: {
      deviceFingerprint?: string;
      deviceType?: number;
      language?: string;
    } = {}
  ): Promise<VoiceVerificationResponse> {
    try {
      console.log(`[VoiceAPIClient] Converting audio URI to base64 for verification`);

      // Convert audio URI to base64
      const base64Audio = await VoiceUtils.convertAudioUriToBase64(audioUri);

      const request: VoiceVerificationRequest = {
        voice_data: base64Audio,
        request_uuid: VoiceUtils.generateRequestUUID(),
        external_id: externalId,
        device_fingerprint: options.deviceFingerprint || VoiceUtils.generateDeviceFingerprint(),
        device_type: options.deviceType || VoiceUtils.getDeviceType(),
        language: options.language || VoiceUtils.detectLanguage(),
      };

      return await this.verify(request);
    } catch (error) {
      console.error(`[VoiceAPIClient] Verification from audio URI failed:`, error);
      throw error;
    }
  }

  async verifyWithRetry(
    request: VoiceVerificationRequest,
    maxRetries: number = 3,
    retryDelay: number = 1000
  ): Promise<VoiceVerificationResponse> {
    return this.verificationService.verifyWithRetry(request, maxRetries, retryDelay);
  }

  async enrollAndVerify(
    enrollmentRequest: VoiceEnrollmentRequest,
    verificationRequest: VoiceVerificationRequest,
    options: {
      delayBetweenCalls?: number;
      verifyRetries?: number;
    } = {}
  ): Promise<{
    enrollment: VoiceEnrollmentResponse;
    verification: VoiceVerificationResponse;
  }> {
    const { delayBetweenCalls = 2000, verifyRetries = 3 } = options;

    try {
      console.log(`[VoiceAPIClient] Starting enrollment and verification flow for external_id: ${enrollmentRequest.external_id}`);

      const enrollment = await this.enroll(enrollmentRequest);

      if (!enrollment.success) {
        throw new VoiceAPIError(500, 'Enrollment failed', 'ENROLLMENT_FAILED');
      }

      if (delayBetweenCalls > 0) {
        console.log(`[VoiceAPIClient] Waiting ${delayBetweenCalls}ms before verification...`);
        await VoiceUtils.delay(delayBetweenCalls);
      }

      const verification = await this.verifyWithRetry(verificationRequest, verifyRetries);

      console.log(`[VoiceAPIClient] Enrollment and verification flow completed successfully`);

      return { enrollment, verification };
    } catch (error) {
      console.error(`[VoiceAPIClient] Enrollment and verification flow failed:`, error);
      throw error;
    }
  }

  async batchVerify(
    requests: VoiceVerificationRequest[],
    options: {
      concurrency?: number;
      onProgress?: (completed: number, total: number) => void;
      onError?: (error: Error, request: VoiceVerificationRequest) => void;
    } = {}
  ): Promise<(VoiceVerificationResponse | Error)[]> {
    return this.verificationService.batchVerify(requests, options);
  }

  cancel(): void {
    console.log('[VoiceAPIClient] Cancelling all requests');
    this.enrollmentService.cancel();
    this.verificationService.cancel();
  }

  updateConfig(newConfig: Partial<VoiceAPIConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.enrollmentService.updateConfig(this.config);
    this.verificationService.updateConfig(this.config);
  }

  getConfig(): VoiceAPIConfig {
    return { ...this.config };
  }

  static createConfig(
    baseUrl: string,
    organisationId: number,
    jwtToken: string,
    timeout?: number
  ): VoiceAPIConfig {
    return {
      baseUrl: baseUrl.replace(/\/$/, ''), // Remove trailing slash
      organisationId,
      jwtToken,
      timeout: timeout || 30000,
    };
  }

  static async healthCheck(baseUrl: string): Promise<boolean> {
    try {
      console.log(`[VoiceAPIClient] Performing health check on: ${baseUrl}`);

      const response = await fetch(`${baseUrl}/health`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
      });

      const isHealthy = response.ok;
      console.log(`[VoiceAPIClient] Health check result: ${isHealthy ? 'HEALTHY' : 'UNHEALTHY'}`);

      return isHealthy;
    } catch (error) {
      console.error('[VoiceAPIClient] Health check failed:', error);
      return false;
    }
  }
}

// Re-export utilities and types for convenience
export { VoiceUtils } from '../utils/voice-utils';
export { VoiceAPIError } from '../types/voice-api';
export type {
  VoiceEnrollmentRequest,
  VoiceVerificationRequest,
  VoiceEnrollmentResponse,
  VoiceVerificationResponse,
  VoiceAPIConfig,
} from '../types/voice-api';
import { VoiceUtils } from '../utils/voice-utils';
import {
  VoiceEnrollmentRequest,
  VoiceEnrollmentResponse,
  VoiceAPIConfig,
  VoiceAPIError,
} from '../types/voice-api';

export class VoiceEnrollmentService {
  private config: VoiceAPIConfig;
  private controller: AbortController | null = null;

  constructor(config: VoiceAPIConfig) {
    this.validateConfig(config);
    this.config = config;
  }

  private validateConfig(config: VoiceAPIConfig): void {
    if (!config.baseUrl || !config.organisationId || !config.jwtToken) {
      throw new VoiceAPIError(
        0,
        'Invalid configuration: baseUrl, organisationId, and jwtToken are required',
        'INVALID_CONFIG'
      );
    }

    if (config.organisationId <= 0) {
      throw new VoiceAPIError(0, 'Invalid organisation ID: must be a positive integer', 'INVALID_ORG_ID');
    }
  }

  private validateEnrollmentRequest(request: VoiceEnrollmentRequest): void {
    if (!request.voice_data) {
      throw new VoiceAPIError(400, 'Voice data is required', 'MISSING_VOICE_DATA');
    }

    if (!request.request_uuid || !VoiceUtils.isValidUUID(request.request_uuid)) {
      throw new VoiceAPIError(400, 'Valid request UUID is required', 'INVALID_UUID');
    }

    if (!request.external_id || request.external_id.trim().length === 0) {
      throw new VoiceAPIError(400, 'External ID is required and cannot be empty', 'INVALID_EXTERNAL_ID');
    }

    if (request.device_type && ![1, 2, 3, 4].includes(request.device_type)) {
      throw new VoiceAPIError(
        400,
        'Invalid device type: must be 1 (Mobile), 2 (Desktop), 3 (Tablet), or 4 (Other)',
        'INVALID_DEVICE_TYPE'
      );
    }

    if (request.language && !VoiceUtils.isValidLanguageCode(request.language)) {
      throw new VoiceAPIError(400, 'Invalid language code format', 'INVALID_LANGUAGE');
    }

    const audioValidation = VoiceUtils.validateAudioData(request.voice_data);
    if (!audioValidation.isValid) {
      throw new VoiceAPIError(
        400,
        `Invalid audio data: ${audioValidation.errors.join(', ')}`,
        'INVALID_AUDIO_DATA'
      );
    }
  }

  private async handleResponse(response: Response): Promise<VoiceEnrollmentResponse> {
    const contentType = response.headers.get('content-type');
    let responseData: any;

    try {
      if (contentType?.includes('application/json')) {
        responseData = await response.json();
      } else {
        responseData = { message: await response.text() };
      }
    } catch (error) {
      throw new VoiceAPIError(
        response.status,
        'Failed to parse response',
        'PARSE_ERROR',
        error
      );
    }

    if (!response.ok) {
      // Log detailed error response for debugging
      console.error('[VoiceEnrollment] API Error Response:', {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        data: responseData
      });

      // Log specific validation errors if available
      if (responseData?.errors && Array.isArray(responseData.errors)) {
        console.error('[VoiceEnrollment] Validation errors:', responseData.errors);
        responseData.errors.forEach((error: any, index: number) => {
          console.error(`[VoiceEnrollment] Error ${index + 1}:`, error);
        });
      }

      let errorMessage: string;

      if (typeof responseData === 'string') {
        errorMessage = responseData;
      } else if (responseData && typeof responseData === 'object') {
        // Extract meaningful error message from object
        if (responseData.message && typeof responseData.message === 'string') {
          errorMessage = responseData.message;
        } else if (responseData.error && typeof responseData.error === 'string') {
          errorMessage = responseData.error;
        } else if (responseData.detail && typeof responseData.detail === 'string') {
          errorMessage = responseData.detail;
        } else {
          // Fallback: create a clean error message without exposing internal structure
          errorMessage = `API Error: ${response.status} ${response.statusText}`;
        }
      } else {
        errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      }

      // Ensure errorMessage is a string and handle potential serialization issues
      if (typeof errorMessage !== 'string') {
        errorMessage = `HTTP ${response.status}: Response parsing error`;
      }

      // Sanitize the error message to avoid exposing internal URLs or sensitive info
      errorMessage = errorMessage.replace(/https?:\/\/[^\s]+/g, '[internal-url]');

      throw new VoiceAPIError(response.status, errorMessage, responseData?.code, responseData);
    }

    return {
      success: true,
      status: response.status,
      data: responseData,
    };
  }

  private createRequestHeaders(): HeadersInit {
    return {
      'Authorization': `Bearer ${this.config.jwtToken}`,
      'Accept': 'application/json',
    };
  }

  private async createFileFromBase64(base64: string, mimeType: string): Promise<any> {
    try {
      const cleanBase64 = base64.replace(/^data:[^;]+;base64,/, '');

      console.log(`[VoiceEnrollment] Creating audio file object (React Native compatible)`);

      // React Native approach: Create a special object that mimics a File
      // This works around React Native's limitations with File/Blob constructors
      const audioFile = {
        uri: `data:${mimeType};base64,${cleanBase64}`,
        type: mimeType,
        name: 'voice.m4a',
        size: Math.floor((cleanBase64.length * 3) / 4), // Approximate size from base64
      };

      console.log(`[VoiceEnrollment] Audio file object created: size=${audioFile.size}, type=${audioFile.type}, name=${audioFile.name}`);
      return audioFile;
    } catch (error) {
      console.error('[VoiceEnrollment] Failed to create file from base64:', error);
      throw new Error(`Failed to create file from base64: ${error}`);
    }
  }

  private validateEnrollmentResult(result: VoiceEnrollmentResponse): void {
    if (!result.data) {
      throw new VoiceAPIError(500, 'Invalid enrollment response: missing data', 'INVALID_RESPONSE');
    }

    // New API format: check for enrollment_id, request_uuid, message, and code
    const { enrollment_id, request_uuid, message, code } = result.data;

    if (!enrollment_id) {
      console.log(`[VoiceEnrollment] Note: enrollment_id not provided by API`);
    }

    if (!request_uuid) {
      console.log(`[VoiceEnrollment] Note: request_uuid not returned from API`);
    }

    if (!message) {
      console.log(`[VoiceEnrollment] Note: message not returned from API`);
    }

    if (!code) {
      console.log(`[VoiceEnrollment] Note: code not returned from API`);
    }
  }

  async enroll(request: VoiceEnrollmentRequest): Promise<VoiceEnrollmentResponse> {
    try {
      console.log(`[VoiceEnrollment] Starting enrollment for external_id: ${request.external_id}`);

      this.validateEnrollmentRequest(request);

      this.controller = new AbortController();
      const timeoutId = setTimeout(() => {
        this.controller?.abort();
      }, this.config.timeout || 30000);

      // Create multipart form data as per API documentation
      const formData = new FormData();

      // Convert base64 to file/blob for multipart upload as required by API
      const audioFile = await this.createFileFromBase64(request.voice_data, 'audio/m4a');

      // Append voice_data using React Native FormData format
      // React Native expects: {uri, type, name} format for file uploads
      formData.append('voice_data', audioFile);

      // Add required fields according to new API documentation
      formData.append('request_uuid', request.request_uuid);
      formData.append('external_id', request.external_id); // Required for enrollment

      // Optional fields - only add if provided
      if (request.device_fingerprint) {
        formData.append('device_fingerprint', request.device_fingerprint);
      }
      if (request.device_type) {
        formData.append('device_type', request.device_type.toString());
      }
      if (request.language) {
        formData.append('language', request.language);
      }

      const url = `${this.config.baseUrl}/organisations/${this.config.organisationId}/enrollments`;

      console.log(`[VoiceEnrollment] Making multipart request to: ${url}`);
      console.log(`[VoiceEnrollment] Form data fields:`, {
        request_uuid: String(request.request_uuid),
        external_id: String(request.external_id),
        device_fingerprint: request.device_fingerprint,
        device_type: request.device_type,
        language: request.language,
        voice_data: `[audio file: ${audioFile.size} bytes, type: ${audioFile.type}, name: ${audioFile.name}]`
      });

      // Create headers without Content-Type to let FormData set the boundary
      const headers = {
        ...this.createRequestHeaders(),
        // Remove Content-Type to let FormData set multipart boundary
      };
      delete headers['Content-Type'];

      console.log(`[VoiceEnrollment] Request headers:`, headers);

      const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: formData,
        signal: this.controller.signal,
      });

      clearTimeout(timeoutId);

      const result = await this.handleResponse(response);
      this.validateEnrollmentResult(result);

      if (result.data) {
        const { enrollment_id, request_uuid, message, code } = result.data;
        console.log(`[VoiceEnrollment] Enrollment completed:`, {
          enrollment_id: enrollment_id,
          request_uuid: request_uuid,
          message: message,
          code: code,
        });
      }

      return result;

    } catch (error) {
      console.error(`[VoiceEnrollment] Enrollment failed for external_id: ${request.external_id}`, error);

      // Check for timeout/abort errors in React Native
      if (error && typeof error === 'object' && ('name' in error) && error.name === 'AbortError') {
        throw new VoiceAPIError(408, 'Request timeout', 'TIMEOUT');
      }

      if (error instanceof VoiceAPIError) {
        throw error;
      }

      const errorMessage = `Enrollment failed: ${VoiceUtils.getErrorMessage(error)}`;
      // Sanitize the error message to prevent exposure of internal URLs
      const sanitizedMessage = errorMessage.replace(/https?:\/\/[^\s]+/g, '[internal-url]');

      throw new VoiceAPIError(
        0,
        sanitizedMessage,
        'UNKNOWN_ERROR',
        error
      );
    } finally {
      this.controller = null;
    }
  }

  async enrollWithRetry(
    request: VoiceEnrollmentRequest,
    maxRetries: number = 3,
    retryDelay: number = 1000
  ): Promise<VoiceEnrollmentResponse> {
    let lastError: Error;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`[VoiceEnrollment] Enrollment attempt ${attempt}/${maxRetries} for external_id: ${request.external_id}`);
        return await this.enroll(request);
      } catch (error) {
        lastError = error as Error;

        // Don't retry client errors (4xx)
        if (error instanceof VoiceAPIError && error.status >= 400 && error.status < 500) {
          throw error;
        }

        if (attempt < maxRetries) {
          console.warn(`[VoiceEnrollment] Attempt ${attempt} failed, retrying in ${retryDelay}ms:`, (error as Error).message);
          await VoiceUtils.delay(retryDelay);
          retryDelay *= 2; // Exponential backoff
        }
      }
    }

    throw lastError!;
  }

  cancel(): void {
    if (this.controller) {
      console.log('[VoiceEnrollment] Cancelling request');
      this.controller.abort();
      this.controller = null;
    }
  }

  updateConfig(newConfig: Partial<VoiceAPIConfig>): void {
    this.config = { ...this.config, ...newConfig };
    this.validateConfig(this.config);
  }

  getConfig(): VoiceAPIConfig {
    return { ...this.config };
  }
}
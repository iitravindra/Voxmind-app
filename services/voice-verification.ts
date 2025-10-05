import { VoiceUtils } from '../utils/voice-utils';
import {
  VoiceVerificationRequest,
  VoiceVerificationResponse,
  VoiceAPIConfig,
  VoiceAPIError,
} from '../types/voice-api';

export class VoiceVerificationService {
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

  private validateVerificationRequest(request: VoiceVerificationRequest): void {
    if (!request.voice_data) {
      throw new VoiceAPIError(400, 'Voice data is required for verification', 'MISSING_VOICE_DATA');
    }

    if (!request.request_uuid || !VoiceUtils.isValidUUID(request.request_uuid)) {
      throw new VoiceAPIError(400, 'Valid request UUID is required', 'INVALID_UUID');
    }

    if (request.external_id !== undefined && request.external_id.trim().length === 0) {
      throw new VoiceAPIError(400, 'External ID cannot be empty if provided', 'INVALID_EXTERNAL_ID');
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

  private async handleResponse(response: Response): Promise<VoiceVerificationResponse> {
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
      console.error('[VoiceVerification] API Error Response:', {
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        data: responseData
      });

      // Log specific validation errors if available
      if (responseData?.errors && Array.isArray(responseData.errors)) {
        console.error('[VoiceVerification] Validation errors:', responseData.errors);
        responseData.errors.forEach((error: any, index: number) => {
          console.error(`[VoiceVerification] Error ${index + 1}:`, error);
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

      console.log(`[VoiceVerification] Creating audio file object (React Native compatible)`);

      // React Native approach: Create a special object that mimics a File
      // This works around React Native's limitations with File/Blob constructors
      const audioFile = {
        uri: `data:${mimeType};base64,${cleanBase64}`,
        type: mimeType,
        name: 'voice.m4a',
        size: Math.floor((cleanBase64.length * 3) / 4), // Approximate size from base64
      };

      console.log(`[VoiceVerification] Audio file object created: size=${audioFile.size}, type=${audioFile.type}, name=${audioFile.name}`);
      return audioFile;
    } catch (error) {
      console.error('[VoiceVerification] Failed to create file from base64:', error);
      throw new Error(`Failed to create file from base64: ${error}`);
    }
  }

  private validateVerificationResult(result: VoiceVerificationResponse): void {
    if (!result.data) {
      throw new VoiceAPIError(500, 'Invalid verification response: missing data', 'INVALID_RESPONSE');
    }

    // New API format: check for verification_id and result fields
    const { verification_id, result: verificationResult, message } = result.data;

    if (!verification_id) {
      console.log(`[VoiceVerification] Note: verification_id not provided by API`);
    }

    // The new API returns "result" field with "PASS" or "FAIL" instead of is_match boolean
    const validResults = ['PASS', 'FAIL'];
    if (!validResults.includes(verificationResult)) {
      console.log(`[VoiceVerification] Note: verification result not in expected format: ${verificationResult}`);
    }

    if (!message) {
      console.log(`[VoiceVerification] Note: message not provided by API`);
    }
  }

  async verify(request: VoiceVerificationRequest): Promise<VoiceVerificationResponse> {
    try {
      console.log(`[VoiceVerification] Starting verification for request_uuid: ${request.request_uuid}`);

      this.validateVerificationRequest(request);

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

      // external_id is optional in the new API - only add if provided
      if (request.external_id) {
        formData.append('external_id', request.external_id);
      }

      // Removing optional fields to fix server-side division by zero error
      // if (request.device_fingerprint) {
      //   formData.append('device_fingerprint', request.device_fingerprint);
      // }
      // if (request.device_type) {
      //   formData.append('device_type', request.device_type.toString());
      // }
      // if (request.language) {
      //   formData.append('language', request.language);
      // }

      if (request.external_id) {
        console.log(`[VoiceVerification] Verifying against external_id: ${request.external_id}`);
      }

      const url = `${this.config.baseUrl}/organisations/${this.config.organisationId}/verifications`;

      console.log(`[VoiceVerification] Making multipart request to: ${url}`);
      console.log(`[VoiceVerification] Form data fields:`, {
        request_uuid: String(request.request_uuid),
        external_id: request.external_id,
        voice_data: `[audio file: ${audioFile.size} bytes, type: ${audioFile.type}, name: ${audioFile.name}]`
      });

      // Create headers without Content-Type to let FormData set the boundary
      const baseHeaders = this.createRequestHeaders() as Record<string, string>;
      const headers = { ...baseHeaders };
      delete headers['Content-Type'];

      console.log(`[VoiceVerification] Request headers:`, headers);

      const response = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: formData,
        signal: this.controller.signal,
      });

      clearTimeout(timeoutId);

      const result = await this.handleResponse(response);
      this.validateVerificationResult(result);

      if (result.data) {
        const { verification_id, result: verificationResult, message } = result.data;
        console.log(`[VoiceVerification] Verification completed:`, {
          verification_id: verification_id,
          result: verificationResult,
          message: message,
          external_id: request.external_id,
        });

        // Convert new API result format to legacy format for backward compatibility
        if (verificationResult) {
          result.data.is_match = verificationResult === 'PASS';
          result.data.match_score = verificationResult === 'PASS' ? 0.9 : 0.1; // Placeholder values
          result.data.confidence_level = verificationResult === 'PASS' ? 'high' : 'low';
        }

        if (verificationResult !== 'PASS') {
          console.log(`[VoiceVerification] Verification result: ${verificationResult} for request_uuid: ${request.request_uuid}`);
        }
      }

      return result;

    } catch (error) {
      console.error(`[VoiceVerification] Verification failed for request_uuid: ${request.request_uuid}`, error);

      // Check for timeout/abort errors in React Native
      if (error && typeof error === 'object' && ('name' in error) && error.name === 'AbortError') {
        throw new VoiceAPIError(408, 'Request timeout', 'TIMEOUT');
      }

      if (error instanceof VoiceAPIError) {
        throw error;
      }

      const errorMessage = `Verification failed: ${VoiceUtils.getErrorMessage(error)}`;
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

  async verifyWithRetry(
    request: VoiceVerificationRequest,
    maxRetries: number = 3,
    retryDelay: number = 1000
  ): Promise<VoiceVerificationResponse> {
    let lastError: Error;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`[VoiceVerification] Verification attempt ${attempt}/${maxRetries} for request_uuid: ${request.request_uuid}`);
        return await this.verify(request);
      } catch (error) {
        lastError = error as Error;

        // Don't retry client errors (4xx)
        if (error instanceof VoiceAPIError && error.status >= 400 && error.status < 500) {
          throw error;
        }

        if (attempt < maxRetries) {
          console.warn(`[VoiceVerification] Attempt ${attempt} failed, retrying in ${retryDelay}ms:`, (error as Error).message);
          await VoiceUtils.delay(retryDelay);
          retryDelay *= 2; // Exponential backoff
        }
      }
    }

    throw lastError!;
  }

  cancel(): void {
    if (this.controller) {
      console.log('[VoiceVerification] Cancelling request');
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

  async batchVerify(
    requests: VoiceVerificationRequest[],
    options: {
      concurrency?: number;
      onProgress?: (completed: number, total: number) => void;
      onError?: (error: Error, request: VoiceVerificationRequest) => void;
    } = {}
  ): Promise<(VoiceVerificationResponse | Error)[]> {
    const { concurrency = 3, onProgress, onError } = options;
    const results: (VoiceVerificationResponse | Error)[] = [];

    console.log(`[VoiceVerification] Starting batch verification for ${requests.length} requests`);

    for (let i = 0; i < requests.length; i += concurrency) {
      const batch = requests.slice(i, i + concurrency);
      const batchPromises = batch.map(async (request) => {
        try {
          return await this.verify(request);
        } catch (error) {
          if (onError) {
            onError(error as Error, request);
          }
          return error as VoiceVerificationResponse;
        }
      });

      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);

      if (onProgress) {
        onProgress(Math.min(i + concurrency, requests.length), requests.length);
      }
    }

    console.log(`[VoiceVerification] Batch verification completed: ${results.length} results`);
    return results;
  }
}
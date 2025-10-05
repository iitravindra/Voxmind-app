export interface VoiceEnrollmentRequest {
  voice_data: string; // Base64 encoded audio for React Native
  request_uuid: string;
  external_id: string;
  device_fingerprint?: string;
  device_type?: number;
  language?: string;
}

export interface VoiceVerificationRequest {
  voice_data: string; // Base64 encoded audio for React Native
  request_uuid: string;
  external_id?: string;
  device_fingerprint?: string;
  device_type?: number;
  language?: string;
}

export interface VoiceAPIResponse {
  success: boolean;
  data?: any;
  error?: string;
  status: number;
}

export interface VoiceEnrollmentResponse extends VoiceAPIResponse {
  data?: {
    enrollment_id: number;
    request_uuid: string;
    message: string;
    code: number;
    // Legacy fields for backward compatibility
    external_id?: string;
    status?: 'completed' | 'failed' | 'processing';
    created_at?: string;
  };
}

export interface VoiceVerificationResponse extends VoiceAPIResponse {
  data?: {
    verification_id: number;
    request_uuid: string;
    result: 'PASS' | 'FAIL';
    message: string;
    code: number;
    // Legacy fields for backward compatibility (added by client)
    match_score?: number;
    is_match?: boolean;
    confidence_level?: 'high' | 'medium' | 'low';
    external_id?: string;
    created_at?: string;
  };
}

export interface VoiceAPIConfig {
  baseUrl: string;
  organisationId: number;
  jwtToken: string;
  timeout?: number;
}

export class VoiceAPIError extends Error {
  public status: number;
  public code?: string;
  public details?: any;

  constructor(status: number, message: string, code?: string, details?: any) {
    super(message);
    this.name = 'VoiceAPIError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type DeviceType =
  | 1  // Mobile
  | 2  // Desktop
  | 3  // Tablet
  | 4; // Other

export type LanguageCode =
  | 'en-US'
  | 'en-UK'
  | 'en-AU'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'it-IT'
  | 'pt-BR';
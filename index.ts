// VoxMind Voice API SDK for React Native
// Main entry point for the voice enrollment and verification services

// Core services
export { VoiceAPIClient } from './services/voice-api-client';
export { VoiceEnrollmentService } from './services/voice-enrollment';
export { VoiceVerificationService } from './services/voice-verification';

// Configuration
export { VOICE_API_CONFIG, DEFAULT_USER_CONFIG } from './services/voice-config';

// Utilities
export { VoiceUtils } from './utils/voice-utils';

// Type exports
export type {
  VoiceEnrollmentRequest,
  VoiceVerificationRequest,
  VoiceEnrollmentResponse,
  VoiceVerificationResponse,
  VoiceAPIConfig,
  DeviceType,
  LanguageCode,
} from './types/voice-api';

// Error handling
export { VoiceAPIError } from './types/voice-api';

// Example usage functions
export {
  VoiceAPIUsageExample,
  enrollUser,
  verifyUser,
  performCompleteAuthFlow,
} from './examples/voice-api-usage';

// Version info
export const VERSION = '1.0.0';
export const SDK_NAME = 'VoxMind Voice API SDK';

/**
 * Quick start example:
 *
 * import { VoiceAPIClient, VOICE_API_CONFIG } from '@/index';
 *
 * const client = new VoiceAPIClient(VOICE_API_CONFIG);
 *
 * // Enroll a user
 * const enrollmentResponse = await client.enrollFromAudioUri(audioUri, 'user123');
 *
 * // Verify a user
 * const verificationResponse = await client.verifyFromAudioUri(audioUri, 'user123');
 * console.log('Is match:', verificationResponse.data?.is_match);
 */
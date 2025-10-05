# VoxMind Voice Verification System Documentation

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Components](#components)
4. [API Integration](#api-integration)
5. [Audio Input Methods](#audio-input-methods)
6. [Error Handling](#error-handling)
7. [Security Considerations](#security-considerations)
8. [Development Setup](#development-setup)
9. [Usage Guide](#usage-guide)
10. [Troubleshooting](#troubleshooting)
11. [Future Enhancements](#future-enhancements)

## Overview

VoxMind is a React Native application that provides secure voice identity verification using biometric voice analysis. The system supports multiple audio input methods including live recording, URL-based audio extraction, and file uploads.

### Key Features

- **Live Voice Recording**: Real-time audio capture with visual feedback
- **Voice Enrollment**: Create voice biometric profiles for users
- **Voice Verification**: Authenticate users using voice biometrics
- **Multiple Audio Sources**: Support for microphone, URLs, and file uploads
- **Cross-Platform**: iOS, Android, and Web support
- **Dark/Light Mode**: Adaptive UI theme support
- **Real-time Processing**: Live audio processing with visual indicators

## Architecture

### Technology Stack

- **Framework**: React Native with Expo SDK ~53.0
- **Navigation**: Expo Router (file-based routing)
- **Audio**: Expo AV (expo-av) - planned migration to expo-audio in SDK 54+
- **File Handling**: Expo Document Picker, Expo File System
- **Icons**: Lucide React Native
- **Styling**: NativeWind (Tailwind CSS for React Native)
- **State Management**: React useState/useEffect hooks
- **TypeScript**: Full TypeScript implementation

### Project Structure

```
app/
├── (tabs)/
│   ├── index.tsx              # Home/Verification screen
│   ├── voice-recording.tsx    # Voice enrollment screen
│   ├── results.tsx           # Results display screen
│   └── _layout.tsx           # Tab navigation layout
├── _layout.tsx               # Root layout
└── +not-found.tsx           # 404 error page

components/
├── ui/
│   ├── IconSymbol.tsx        # Cross-platform icons
│   └── TabBarBackground.tsx  # Platform-specific tab styling
└── [other-components].tsx

services/
├── voice-api-client.ts       # Main API client
├── voice-verification.ts     # Verification service
├── voice-enrollment.ts       # Enrollment service
└── voice-config.ts          # Configuration

types/
└── voice-api.ts             # TypeScript type definitions

hooks/
├── useColorScheme.ts        # Theme detection
└── useThemeColor.ts         # Theme-aware colors
```

## Components

### Home Screen (`app/(tabs)/index.tsx`)

The main verification interface with three input methods:

#### Features

- **Audio Source Selection**: Tabbed interface for input method selection
- **Live Recording**: Microphone-based voice capture
- **URL Input**: Support for direct audio URLs
- **File Upload**: Local audio file selection
- **Visual Feedback**: Recording animations and status indicators

#### State Management

```typescript
interface VoiceState {
  recording: Audio.Recording | null;
  isRecording: boolean;
  recordingTime: number;
  isProcessing: boolean;
  status: "idle" | "recording" | "processing" | "completed" | "error";
  completedResponse?: any;
}
```

#### Key Functions

- `startRecording()`: Initialize audio recording
- `stopRecording()`: Stop and process recording
- `processVoiceVerification()`: Send audio to API
- `processUrlVerification()`: Handle URL-based verification
- `processFileVerification()`: Handle file-based verification

### Voice Enrollment Screen (`app/(tabs)/voice-recording.tsx`)

Handles voice profile creation with similar interface to verification.

#### Features

- **Enrollment Process**: Create voice biometric profiles
- **Recording Controls**: Start/stop/cancel recording
- **Progress Tracking**: Visual progress indicators
- **Auto-navigation**: Redirect to results after completion

### Results Screen (`app/(tabs)/results.tsx`)

Displays verification and enrollment results with detailed API responses.

#### Features

- **Result History**: Chronological list of all voice operations
- **Detailed View**: Expandable result cards with full API response
- **Raw Data Display**: Complete API response in formatted JSON
- **Status Indicators**: Visual success/failure indicators

## API Integration

### Voice API Client (`services/voice-api-client.ts`)

Central API client handling all voice operations.

#### Configuration

```typescript
interface VoiceAPIConfig {
  baseUrl: string;
  organisationId: number;
  jwtToken: string;
  timeout?: number;
}
```

#### Key Methods

- `enroll(request)`: Create voice profile
- `verify(request)`: Verify voice against profile
- `enrollFromAudioUri()`: Enroll using audio file URI
- `verifyFromAudioUri()`: Verify using audio file URI
- `healthCheck()`: API health verification

### Request/Response Types

#### Enrollment Request

```typescript
interface VoiceEnrollmentRequest {
  voice_data: string; // Base64 encoded audio
  request_uuid: string; // Unique request identifier
  external_id: string; // User identifier
  device_fingerprint?: string;
  device_type?: number; // 1=Mobile, 2=Desktop, 3=Tablet, 4=Other
  language?: string; // Language code (e.g., 'en-US')
}
```

#### Verification Request

```typescript
interface VoiceVerificationRequest {
  voice_data: string; // Base64 encoded audio
  request_uuid: string; // Unique request identifier
  external_id?: string; // Optional - system can auto-identify
  device_fingerprint?: string;
  device_type?: number;
  language?: string;
}
```

#### Verification Response

```typescript
interface VoiceVerificationResponse {
  success: boolean;
  status: number;
  data?: {
    verification_id: number;
    request_uuid: string;
    result: "PASS" | "FAIL";
    message: string;
    code: number;
    // Legacy compatibility fields
    match_score?: number;
    is_match?: boolean;
    confidence_level?: "high" | "medium" | "low";
    external_id?: string;
  };
}
```

## Audio Input Methods

### 1. Live Recording (Microphone)

**Implementation**: Uses Expo AV for audio capture

**Features**:

- Real-time recording with visual feedback
- 30-second maximum duration
- High-quality audio preset
- Haptic feedback for user interactions
- Recording progress indicator

**Permissions Required**:

- iOS: `NSMicrophoneUsageDescription`
- Android: `RECORD_AUDIO`

**Code Example**:

```typescript
const startRecording = async () => {
  const { status } = await Audio.requestPermissionsAsync();
  if (status !== "granted") return;

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  const recording = new Audio.Recording();
  await recording.prepareToRecordAsync(
    Audio.RecordingOptionsPresets.HIGH_QUALITY
  );
  await recording.startAsync();
};
```

### 2. URL-Based Audio

**Supported URLs**:

- Direct audio files (MP3, WAV, M4A, AAC, OGG, FLAC)
- YouTube URLs (requires additional setup)
- Spotify URLs (requires additional setup)
- SoundCloud URLs (requires additional setup)

**URL Validation**:

```typescript
const validateAudioUrl = (url: string) => {
  const urlObj = new URL(url);
  const domain = urlObj.hostname.toLowerCase();

  // Check for supported platforms
  if (domain.includes("youtube.com") || domain.includes("youtu.be")) {
    return { isValid: true, type: "youtube" };
  }

  // Check for direct audio files
  const audioExtensions = [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"];
  if (
    audioExtensions.some((ext) => urlObj.pathname.toLowerCase().endsWith(ext))
  ) {
    return { isValid: true, type: "direct" };
  }

  return { isValid: false, error: "Unsupported URL format" };
};
```

### 3. File Upload

**Supported Formats**:

- MP3 (audio/mpeg, audio/mp3)
- WAV (audio/wav, audio/x-wav)
- M4A (audio/m4a)
- AAC (audio/aac)
- OGG (audio/ogg)
- FLAC (audio/flac)

**File Validation**:

```typescript
const validateAudioFile = (file: DocumentPickerAsset) => {
  // Check file size (50MB limit)
  if (file.size && file.size > 50 * 1024 * 1024) {
    return { isValid: false, error: "File too large (max 50MB)" };
  }

  // Check MIME type
  const supportedTypes = ["audio/mpeg", "audio/wav", "audio/m4a", "audio/aac"];
  if (file.mimeType && !supportedTypes.includes(file.mimeType.toLowerCase())) {
    return { isValid: false, error: "Unsupported file type" };
  }

  return { isValid: true };
};
```

## Error Handling

### Error Categories

#### 1. Network Errors

- Connection timeouts
- Server unavailability
- Invalid responses

#### 2. Audio Processing Errors

- Invalid audio format
- Corrupted audio data
- Insufficient audio quality

#### 3. User Input Errors

- Invalid URLs
- Unsupported file formats
- Missing permissions

#### 4. API Errors

- Authentication failures
- Rate limiting
- Service unavailable

### Error Response Handling

```typescript
class VoiceAPIError extends Error {
  public status: number;
  public code?: string;
  public details?: any;

  constructor(status: number, message: string, code?: string, details?: any) {
    super(message);
    this.name = "VoiceAPIError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
```

### User-Friendly Error Messages

The system provides contextual error messages:

- **"Invalid audio recording"** → "Please ensure you speak clearly"
- **"Network timeout"** → "Please check your internet connection"
- **"Unsupported file"** → "Please use MP3, WAV, M4A, AAC, OGG, or FLAC files"
- **"File too large"** → "Please use files smaller than 50MB"

## Security Considerations

### Data Protection

- Audio data is transmitted as Base64 encoded strings
- No permanent local storage of voice data
- Temporary files are immediately cleaned up
- API communications use HTTPS

### Authentication

- JWT-based API authentication
- Organization-scoped access control
- Request UUID tracking for audit trails

### Privacy

- Voice data processing is server-side only
- No client-side voice analysis or storage
- User consent required for microphone access

### Input Validation

- URL format validation
- File type and size validation
- Audio format verification
- Request sanitization

## Development Setup

### Prerequisites

```bash
# Node.js 18+ and npm
node --version
npm --version

# Expo CLI
npm install -g @expo/cli

# iOS (macOS only)
xcode-select --install

# Android
# Install Android Studio and configure environment
```

### Installation

```bash
# Clone repository
git clone <repository-url>
cd voxmind-app

# Install dependencies
npm install

# Start development server
npm start
# or
npx expo start
```

### Platform-Specific Commands

```bash
# iOS Simulator
npm run ios

# Android Emulator
npm run android

# Web Browser
npm run web

# Linting
npm run lint
```

### Environment Configuration

Create `.env` file:

```bash
VOICE_API_BASE_URL=https://api.voxmind.com
VOICE_API_ORG_ID=123
VOICE_API_JWT_TOKEN=your_jwt_token
```

Update `services/voice-config.ts`:

```typescript
export const VOICE_API_CONFIG = {
  baseUrl: process.env.VOICE_API_BASE_URL || "https://api.voxmind.com",
  organisationId: parseInt(process.env.VOICE_API_ORG_ID || "123"),
  jwtToken: process.env.VOICE_API_JWT_TOKEN || "your_jwt_token",
  timeout: 30000,
};
```

## Usage Guide

### Voice Enrollment Process

1. **Navigate to Enrollment Tab**
2. **Grant Microphone Permission** (if prompted)
3. **Tap Microphone Button** to start recording
4. **Speak Clearly** for 10-30 seconds
5. **Tap Stop** or wait for auto-stop
6. **Wait for Processing** (shows progress indicator)
7. **View Results** (auto-navigates to results screen)

### Voice Verification Process

1. **Navigate to Home Tab**
2. **Select Audio Source**:
   - **Live Recording**: Tap microphone button
   - **URL**: Enter direct audio URL
   - **File Upload**: Select local audio file
3. **Process Audio** (automatic or manual trigger)
4. **View Results** with match status and confidence

### Viewing Results

- **Results Tab**: Shows chronological history
- **Tap Result Card**: Expand for detailed view
- **Raw API Response**: Complete JSON response data
- **Status Indicators**: Visual success/failure indicators

## Troubleshooting

### Common Issues

#### Microphone Not Working

```bash
# Check permissions
Settings > Privacy & Security > Microphone > [App Name]

# iOS Simulator: Use Hardware > Audio Input
# Android Emulator: Ensure virtual microphone is enabled
```

#### File Upload Not Working

```bash
# Ensure file is supported format
# Check file size (max 50MB)
# Try direct audio URL instead
```

#### API Connection Issues

```bash
# Verify internet connection
# Check API configuration in voice-config.ts
# Confirm JWT token validity
# Test with API health check endpoint
```

#### Build/Runtime Errors

```bash
# Clear Expo cache
npx expo start --clear

# Reinstall dependencies
rm -rf node_modules package-lock.json
npm install

# Reset Metro bundler
npx expo start --reset-cache
```

### Debug Mode

Enable detailed logging:

```typescript
// Add to app/_layout.tsx
if (__DEV__) {
  console.log("[DEBUG] Development mode enabled");
  // Enable additional logging
}
```

### Performance Optimization

- **Audio Quality**: Use HIGH_QUALITY preset for better accuracy
- **Network**: Implement retry logic for unreliable connections
- **Memory**: Clean up audio recordings after processing
- **Battery**: Limit recording duration to conserve battery

## Future Enhancements

### Planned Features

#### 1. Enhanced Audio Sources

- **YouTube Integration**: Direct YouTube audio extraction
- **Spotify Integration**: Spotify Web API integration
- **Cloud Storage**: Google Drive, Dropbox file access
- **Streaming Audio**: Real-time audio stream processing

#### 2. Advanced Verification

- **Multi-Factor**: Combine voice with other biometrics
- **Continuous Authentication**: Background voice monitoring
- **Anti-Spoofing**: Liveness detection and replay attack prevention
- **Noise Reduction**: Advanced audio preprocessing

#### 3. User Experience

- **Offline Mode**: Local processing capabilities
- **Voice Training**: Guided enrollment process
- **Accessibility**: Voice commands and screen reader support
- **Internationalization**: Multi-language support

#### 4. Analytics & Monitoring

- **Usage Analytics**: User interaction tracking
- **Performance Metrics**: API response time monitoring
- **Error Reporting**: Automated crash reporting
- **A/B Testing**: Feature flag system

#### 5. Security Enhancements

- **Biometric Encryption**: On-device voice data encryption
- **Zero-Knowledge**: Client-side voice template generation
- **Audit Logging**: Comprehensive access logging
- **Compliance**: GDPR, CCPA, HIPAA compliance features

### Technical Improvements

#### 1. Architecture

- **State Management**: Redux/Zustand for complex state
- **Caching**: Audio processing result caching
- **Background Processing**: Background task support
- **Modular Architecture**: Plugin-based audio source system

#### 2. Performance

- **Audio Compression**: Efficient audio encoding
- **Lazy Loading**: Component and route lazy loading
- **Memory Management**: Improved garbage collection
- **Bundle Optimization**: Tree shaking and code splitting

#### 3. Testing

- **Unit Tests**: Jest-based component testing
- **Integration Tests**: API integration testing
- **E2E Tests**: Detox end-to-end testing
- **Performance Tests**: Audio processing benchmarks

### Migration Plans

#### Expo Audio Migration (SDK 54+)

```typescript
// Current: expo-av
import { Audio } from "expo-av";

// Future: expo-audio
import { Audio } from "expo-audio";
```

#### React Native New Architecture

- **TurboModules**: Native module optimization
- **Fabric Renderer**: New rendering system
- **Concurrent Features**: React 18+ concurrent rendering

---

## Contributing

### Development Workflow

1. Fork repository
2. Create feature branch
3. Implement changes with tests
4. Run lint and type checking
5. Submit pull request

### Code Style

- **TypeScript**: Strict mode enabled
- **ESLint**: Expo configuration
- **Prettier**: Code formatting
- **Conventional Commits**: Commit message format

### Testing Requirements

- Unit tests for utilities
- Integration tests for API clients
- Manual testing on iOS/Android devices
- Performance testing for audio processing

---

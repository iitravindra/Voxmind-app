import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useColorScheme } from '@/hooks/useColorScheme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cn } from '@/lib/utils';

interface RecordingResult {
  id: string;
  timestamp: Date;
  status: 'success' | 'error';
  message: string;
  type?: 'enrollment' | 'verification';
  duration?: number;
  data?: any;
  error?: string;
  verificationDetails?: {
    verification_id?: number;
    external_id?: string;
    message?: string;
    recording_duration?: number;
    is_match?: any;
    match_score?: any;
    confidence_level?: any;
    result?: string;
  };
  enrollmentDetails?: {
    external_id?: string;
    recording_duration?: number;
  };
}

export default function ResultsScreen() {
  const [results, setResults] = useState<RecordingResult[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const params = useLocalSearchParams();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  const loadResults = async () => {
    try {
      console.log('Loading results from AsyncStorage...');
      const stored = await AsyncStorage.getItem('voiceResults');
      console.log('Stored data:', stored);
      if (stored) {
        const parsedResults = JSON.parse(stored).map((r: any) => ({
          ...r,
          timestamp: new Date(r.timestamp)
        }));
        console.log('Parsed results count:', parsedResults.length);
        console.log('Parsed results:', parsedResults);
        setResults(parsedResults);
      } else {
        console.log('No stored results found');
      }
    } catch (error) {
      console.error('Failed to load results:', error);
    }
  };

  useEffect(() => {
    console.log('Results component mounted, loading results...');
    loadResults();
  }, []);

  // Refresh results when the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      console.log('Results screen focused, reloading results...');
      loadResults();
    }, [])
  );

  const addNewResult = useCallback(async () => {
    console.log('addNewResult called');
    let message = 'Recording completed successfully';
    let responseData = undefined;
    let resultType: 'enrollment' | 'verification' = 'enrollment';

    // Check if this is a verification or enrollment result
    if (params.type) {
      resultType = params.type as 'enrollment' | 'verification';
    }

    if (params.response) {
      try {
        const parsed = JSON.parse(params.response as string);
        responseData = parsed;
        resultType = parsed.type || resultType;

        if (resultType === 'verification') {
          message = parsed.message || 'Voice verification completed';
        } else {
          message = parsed.message || 'Voice enrollment completed';
        }
        console.log('Parsed response data:', parsed);
      } catch (error) {
        console.error('Failed to parse response:', error);
        message = 'Recording completed successfully';
      }
    }
    
    // Determine the actual status based on the response data
    let actualStatus: 'success' | 'error' = 'success';
    let actualMessage = message;
    
    if (params.error) {
      actualStatus = 'error';
      actualMessage = params.error as string;
    } else if (responseData) {
      // Check various error patterns in API response
      if (responseData.success === false || 
          responseData.error || 
          responseData.status === 'error' ||
          responseData.message?.toLowerCase().includes('error') ||
          responseData.message?.toLowerCase().includes('failed')) {
        actualStatus = 'error';
        actualMessage = responseData.error || responseData.message || 'API request failed';
      }
    }
    
    const newResult: RecordingResult = {
      id: Date.now().toString(),
      timestamp: new Date(),
      status: actualStatus,
      message: actualMessage,
      type: resultType,
      data: responseData,
      error: actualStatus === 'error' ? actualMessage : undefined,
      verificationDetails: resultType === 'verification' && responseData?.verificationDetails ? {
        is_match: responseData.verificationDetails.is_match,
        match_score: responseData.verificationDetails.match_score,
        confidence_level: responseData.verificationDetails.confidence_level,
        external_id: responseData.verificationDetails.external_id,
      } : undefined,
      enrollmentDetails: resultType === 'enrollment' && responseData?.enrollmentDetails ? {
        external_id: responseData.enrollmentDetails.external_id,
        recording_duration: responseData.enrollmentDetails.recording_duration,
      } : undefined,
    };

    console.log('Creating new result:', newResult);

    setResults(prevResults => {
      console.log('Previous results count:', prevResults.length);
      const updatedResults = [newResult, ...prevResults];
      console.log('Updated results count:', updatedResults.length);
      
      // Save to storage
      AsyncStorage.setItem('voiceResults', JSON.stringify(updatedResults)).then(() => {
        console.log('Results saved to AsyncStorage');
      }).catch(error => {
        console.error('Failed to save results:', error);
      });
      return updatedResults;
    });
  }, [params.response, params.error, params.type]);

  useEffect(() => {
    // Always add new result when we have fresh params, regardless of content
    console.log('Results page - checking params:');
    console.log('params.response:', params.response);
    console.log('params.error:', params.error);

    if (params.response || params.error) {
      console.log('Adding new result...');
      addNewResult();
    }
  }, [params.response, params.error, params.type, addNewResult]);

  const formatTime = (date: Date) => {
    const now = new Date();
    const diff = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return date.toLocaleDateString();
  };

  const toggleExpanded = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const renderResult = ({ item }: { item: RecordingResult }) => {
    const isExpanded = expandedId === item.id;

    return (
      <TouchableOpacity
        onPress={() => toggleExpanded(item.id)}
        activeOpacity={0.7}
        className={cn("mb-3 p-4 rounded-2xl", isDark ? "bg-gray-900/50" : "bg-white/70")}
      >
            <View className="flex-row items-start">
              <View className="mr-3 mt-0.5">
                <Text className="text-xl">
                  {item.type === 'verification' ? 'Verify' : 'Enroll'}
                </Text>
              </View>
              <View className="flex-1">
                <View className="flex-row items-center justify-between mb-1">
                  <Text className={cn(
                    "text-xs font-bold tracking-wider",
                    item.type === 'verification' ? 'text-green-500' : 'text-blue-500'
                  )}>
                    {item.type === 'verification' ? 'VERIFICATION' : 'ENROLLMENT'}
                  </Text>
                  <Text className={cn(
                    "text-base",
                    item.status === 'success' ? 'text-green-500' : 'text-red-500'
                  )}>
                    {item.status === 'success' ? 'Success' : 'Failed'}
                  </Text>
                </View>
                <Text className={cn("text-base font-semibold mb-1 leading-5", isDark ? "text-white" : "text-gray-900")}>
                  {item.message}
                </Text>
                <Text className={cn("text-sm font-normal", isDark ? "text-gray-400" : "text-gray-600")}>
                  {formatTime(item.timestamp)}
                </Text>
                {/* Show quick verification result */}
                {item.type === 'verification' && item.verificationDetails && (
                  <Text className={cn("text-xs font-semibold mt-1", isDark ? "text-gray-400" : "text-gray-600")}>
                    Verification ID: {item.verificationDetails.verification_id}
                  </Text>
                )}
              </View>
            </View>

          {isExpanded && (
            <View className={cn("border-t pt-4 mt-3", isDark ? "border-gray-700" : "border-gray-200")}>
              {/* Show verification details if available */}
              {item.verificationDetails && (
                <View className="mb-4">
                  <Text className={cn("text-sm font-semibold mb-2", isDark ? "text-gray-300" : "text-gray-600")}>
                    Verification Details:
                  </Text>
                  <View className="bg-blue-500/5 rounded-lg p-3">
                    <View className="flex-row justify-between items-center mb-2">
                      <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>Verification ID:</Text>
                      <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                        {item.verificationDetails.verification_id}
                      </Text>
                    </View>
                    <View className="flex-row justify-between items-center mb-2">
                      <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>External ID:</Text>
                      <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                        {item.verificationDetails.external_id}
                      </Text>
                    </View>
                    {item.verificationDetails.message && (
                      <View className="flex-row justify-between items-center mb-2">
                        <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>Message:</Text>
                        <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                          {item.verificationDetails.message}
                        </Text>
                      </View>
                    )}
                    {item.verificationDetails.recording_duration && (
                      <View className="flex-row justify-between items-center">
                        <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>Recording Duration:</Text>
                        <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                          {item.verificationDetails.recording_duration}s
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* Show enrollment details if available */}
              {item.enrollmentDetails && (
                <View className="mb-4">
                  <Text className={cn("text-sm font-semibold mb-2", isDark ? "text-gray-300" : "text-gray-600")}>
                    Enrollment Details:
                  </Text>
                  <View className="bg-blue-500/5 rounded-lg p-3">
                    {item.data?.enrollment_id && (
                      <View className="flex-row justify-between items-center mb-2">
                        <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>Enrollment ID:</Text>
                        <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                          {item.data.enrollment_id}
                        </Text>
                      </View>
                    )}
                    {item.enrollmentDetails.external_id && (
                      <View className="flex-row justify-between items-center mb-2">
                        <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>User ID:</Text>
                        <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                          {item.enrollmentDetails.external_id}
                        </Text>
                      </View>
                    )}
                    {item.enrollmentDetails.recording_duration && (
                      <View className="flex-row justify-between items-center">
                        <Text className={cn("text-sm font-medium flex-1", isDark ? "text-gray-400" : "text-gray-600")}>Duration:</Text>
                        <Text className={cn("text-sm font-semibold text-right flex-1", isDark ? "text-white" : "text-gray-900")}>
                          {item.enrollmentDetails.recording_duration}s
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* Show exact API response */}
              {item.data && (
                <View className="mb-4">
                  <Text className={cn("text-sm font-semibold mb-2", isDark ? "text-gray-300" : "text-gray-600")}>
                    Complete API Response:
                  </Text>
                  <ScrollView className={cn("rounded-lg p-3 min-h-32 max-h-80 border", isDark ? "bg-gray-800 border-gray-700" : "bg-gray-50 border-gray-200")} nestedScrollEnabled>
                    <Text className={cn("font-mono text-xs leading-5", isDark ? "text-gray-200" : "text-gray-800")}>
                      {JSON.stringify(item.data, null, 2)}
                    </Text>
                  </ScrollView>
                  <Text className={cn("text-xs mt-1 text-center", isDark ? "text-gray-500" : "text-gray-400")}>
                    Scroll to view complete response
                  </Text>
                </View>
              )}

              {item.error && (
                <View className="mb-4">
                  <Text className={cn("text-sm font-semibold mb-2", isDark ? "text-gray-300" : "text-gray-600")}>
                    Error Details:
                  </Text>
                  <Text className="text-sm leading-5 text-red-500">
                    {item.error}
                  </Text>
                </View>
              )}
            </View>
          )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView className="flex-1" edges={["top"]}>
      <View className={cn("flex-1", isDark ? "bg-black" : "bg-gray-50")}>
        <View className="items-center pt-5 pb-5 px-6">
          <Text className={cn("text-3xl font-bold mb-2 text-center", isDark ? "text-white" : "text-gray-900")}>
            Results
          </Text>
          <Text className={cn("text-base text-center font-medium", isDark ? "text-gray-300" : "text-gray-600")}>
            Voice activity history ({results.length})
          </Text>
        </View>

        {results.length === 0 ? (
          <View className="flex-1 justify-center items-center px-10">
            <Text className={cn("text-lg font-semibold mb-2", isDark ? "text-gray-400" : "text-gray-500")}>
              No recordings yet
            </Text>
            <Text className={cn("text-sm text-center leading-5", isDark ? "text-gray-500" : "text-gray-400")}>
              Complete a voice enrollment or verification to see results here
            </Text>
          </View>
        ) : (
          <FlatList
            data={results}
            renderItem={renderResult}
            keyExtractor={(item) => item.id}
            className="flex-1"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20 }}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </SafeAreaView>
  );
}


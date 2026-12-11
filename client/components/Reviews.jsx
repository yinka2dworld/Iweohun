import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Text, TextInput, TouchableOpacity, View, useColorScheme } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import axios from 'axios';
import tw from 'twrnc';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Colors } from '@/constants/Colors';

const Reviews = ({ bookId }) => {
  const [reviews, setReviews] = useState([]);
  const [reviewText, setReviewText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [replyName, setReplyName] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const colors = Colors[useColorScheme() || 'light'];
  const apiUrl = Constants.manifest?.extra?.API_BASE_URL || Constants.expoConfig?.extra?.API_BASE_URL;

  const fetchReviews = useCallback(async () => {
    const token = await SecureStore.getItemAsync('authToken');
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get(`${apiUrl}/bookReviews/${bookId}`, { headers: { Authorization: `Bearer ${token}` } });
      setReviews(data);
    } catch (fetchError) {
      console.error('Error fetching reviews:', fetchError);
      setError('Unable to load reviews.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, bookId]);

  useEffect(() => {
    fetchReviews();
    SecureStore.getItemAsync('username').then(setUsername);
  }, [fetchReviews]);

  const handleAddReview = async () => {
    const sendingText = reviewText.trim();
    if (!sendingText || sending) return;
    setSending(true);
    setError('');
    try {
      const token = await SecureStore.getItemAsync('authToken');
      const userId = await SecureStore.getItemAsync('userId');
      const reviewedBy = await SecureStore.getItemAsync('username');
      if (!token || !userId) {
        setError('Please sign in to post a review.');
        return;
      }
      await axios.post(`${apiUrl}/addReview`, { bookId, reviewedBy, userId, review: sendingText, parentReview: replyTo }, { headers: { Authorization: `Bearer ${token}` } });
      setReviewText('');
      setReplyTo(null);
      setReplyName('');
      await fetchReviews();
    } catch (sendError) {
      console.error('Error adding review:', sendError);
      setError('Unable to post your review.');
    } finally {
      setSending(false);
    }
  };

  const handleReply = (review) => {
    setReplyTo(review._id);
    setReplyName(review.reviewedBy || 'this user');
    inputRef.current?.focus();
  };

  const getInitials = (name) => name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();

  const renderReview = ({ item, depth = 0 }) => (
    <View style={[tw`mb-2 p-3 rounded-lg border`, { marginLeft: depth * 16, marginRight: 24, backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[tw`font-bold text-base mb-2`, { color: colors.primary }]}>{item.reviewedBy}</Text>
      <Text style={[tw`text-base mb-2`, { color: colors.text }]}>{item.review}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Reply to ${item.reviewedBy}`} onPress={() => handleReply(item)} hitSlop={8}>
        <Text style={[tw`text-xs font-semibold`, { color: colors.muted }]}>Reply</Text>
      </TouchableOpacity>
      {item.replies?.map((reply) => <View key={reply._id}>{renderReview({ item: reply, depth: depth + 1 })}</View>)}
    </View>
  );

  return (
    <KeyboardAvoidingView style={[tw`flex-1`, { backgroundColor: colors.background }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[tw`px-4 pt-3 pb-3 border-b`, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {error ? <Text style={[tw`text-xs mb-2`, { color: colors.danger }]}>{error}</Text> : null}
        {replyTo ? <View style={tw`flex-row items-center justify-between mb-2`}>
          <Text style={[tw`text-xs`, { color: colors.muted }]}>Replying to {replyName}</Text>
          <TouchableOpacity onPress={() => { setReplyTo(null); setReplyName(''); }} hitSlop={8}><MaterialCommunityIcons name="close" size={17} color={colors.muted} /></TouchableOpacity>
        </View> : null}
        <View style={tw`flex-row items-center`}>
          <View style={[tw`w-9 h-9 rounded-full items-center justify-center mr-3`, { backgroundColor: colors.surfaceAlt }]}>
            <Text style={[tw`text-xs font-bold`, { color: colors.muted }]}>{username ? getInitials(username) : <MaterialCommunityIcons name="account" size={18} color={colors.muted} />}</Text>
          </View>
          <View style={[tw`flex-1 flex-row items-center rounded-full px-4`, { backgroundColor: colors.surfaceAlt }]}>
            <TextInput ref={inputRef} style={[tw`flex-1 py-2 text-sm`, { color: colors.text, maxHeight: 88 }]} placeholder={replyTo ? 'Add a reply...' : 'Add a review...'} placeholderTextColor={colors.placeholder} value={reviewText} onChangeText={setReviewText} multiline />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={replyTo ? 'Post reply' : 'Post review'} disabled={!reviewText.trim() || sending} onPress={handleAddReview} style={tw`ml-2 p-1`}>
              {sending ? <ActivityIndicator size="small" color={colors.primary} /> : <MaterialCommunityIcons name="send" size={20} color={reviewText.trim() ? colors.primary : colors.muted} />}
            </TouchableOpacity>
          </View>
        </View>
      </View>
      <FlatList style={tw`flex-1`} data={reviews} keyExtractor={(item) => item._id} renderItem={renderReview} contentContainerStyle={tw`pt-4`} ListEmptyComponent={!loading ? <Text style={[tw`text-center`, { color: colors.muted }]}>No reviews yet. Be the first!</Text> : null} ListFooterComponent={loading ? <ActivityIndicator style={tw`py-4`} color={colors.primary} /> : null} />
    </KeyboardAvoidingView>
  );
};

export default Reviews;

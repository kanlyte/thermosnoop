import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
    StyleSheet,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { OtpInput } from 'react-native-otp-entry';
import { RESET_PASSWORD } from '../screens';
import {
    useSendOtp2Mutation,
    useVerifyOtp2Mutation,
} from '../../redux/apis/baseApi';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Turns API errors into messages a user can act on
const SERVER_MESSAGES = {
    'user not found': "We couldn't find an account with that email.",
    'wrong email format': 'Enter a valid email address.',
    'otp incorrect': 'That code is incorrect. Check your email and try again.',
    'otp expired': 'That code has expired. Tap "Resend code" to get a new one.',
    'no otp found': 'No code was requested for this account. Send a new one.',
};

const getErrorMessage = (error, fallback) => {
    if (error?.isNetworkError) {
        return "Can't reach the server. Check your internet connection and try again.";
    }
    const serverMessage =
        typeof error?.data === 'string' ? error.data.toLowerCase() : '';
    if (SERVER_MESSAGES[serverMessage]) {
        return SERVER_MESSAGES[serverMessage];
    }
    if (error?.status >= 500) {
        return 'Something went wrong on our side. Please try again in a moment.';
    }
    return fallback;
};

const Banner = ({ type, message }) => {
    if (!message) {
        return null;
    }
    const isError = type === 'error';
    return (
        <View
            style={[styles.banner, isError ? styles.banner_error : styles.banner_success]}
            accessibilityLiveRegion="polite"
        >
            <MIcon
                name={isError ? 'alert-circle-outline' : 'check-circle-outline'}
                size={20}
                color={isError ? '#b3261e' : '#1e6b2f'}
            />
            <Text
                style={[styles.banner_txt, isError ? styles.banner_txt_error : styles.banner_txt_success]}
            >
                {message}
            </Text>
        </View>
    );
};

const ForgotPasswd = ({ navigation }) => {
    const [step, setStep] = useState('email'); // 'email' | 'otp'
    const [email, setEmail] = useState('');
    const [emailError, setEmailError] = useState('');
    const [otp, setOtp] = useState('');
    const [userId, setUserId] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [cooldown, setCooldown] = useState(0);
    const otpRef = useRef(null);

    const [sendOtp, { isLoading: isSendingOtp }] = useSendOtp2Mutation();
    const [verifyOtp, { isLoading: isVerifyingOtp }] = useVerifyOtp2Mutation();

    useEffect(() => {
        if (cooldown <= 0) {
            return;
        }
        const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
        return () => clearTimeout(timer);
    }, [cooldown]);

    const handleSendOtp = async () => {
        const trimmedEmail = email.trim();
        setError('');
        setNotice('');

        if (!trimmedEmail) {
            setEmailError('Enter the email you signed up with.');
            return;
        }
        if (!EMAIL_REGEX.test(trimmedEmail)) {
            setEmailError('Enter a valid email address.');
            return;
        }
        setEmailError('');

        try {
            const response = await sendOtp(trimmedEmail).unwrap();
            const id = response?.result?.user_id;
            if (!response?.status || !id) {
                setError("We couldn't send the code. Please try again.");
                return;
            }
            setUserId(id);
            setOtp('');
            otpRef.current?.clear();
            setStep('otp');
            setCooldown(RESEND_COOLDOWN_SECONDS);
            setNotice(`We sent a ${OTP_LENGTH}-digit code to ${trimmedEmail}. It expires in 3 minutes.`);
        } catch (err) {
            setError(
                getErrorMessage(err, "We couldn't send the code. Please try again."),
            );
        }
    };

    const handleVerifyOtp = async () => {
        setError('');
        setNotice('');

        if (otp.length !== OTP_LENGTH) {
            setError(`Enter all ${OTP_LENGTH} digits of the code.`);
            return;
        }

        try {
            const response = await verifyOtp({
                user_id: userId,
                otp: parseInt(otp, 10),
            }).unwrap();
            if (!response?.status) {
                setError(
                    getErrorMessage(
                        { data: response?.reason },
                        "We couldn't verify the code. Please try again.",
                    ),
                );
                return;
            }
            navigation.navigate(RESET_PASSWORD, { userId });
        } catch (err) {
            setError(
                getErrorMessage(err, "We couldn't verify the code. Please try again."),
            );
        }
    };

    const handleChangeEmail = () => {
        setStep('email');
        setOtp('');
        setError('');
        setNotice('');
    };

    const isOtpStep = step === 'otp';

    return (
        <SafeAreaView style={styles.safe} edges={['bottom', 'left', 'right']}>
            <KeyboardAvoidingView
                style={styles.safe}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    contentContainerStyle={styles.container}
                    keyboardShouldPersistTaps="handled"
                >
                    <View style={styles.icon_ctr}>
                        <MIcon
                            name={isOtpStep ? 'email-check-outline' : 'lock-reset'}
                            size={30}
                            color="darkgreen"
                        />
                    </View>

                    <Text style={styles.header}>
                        {isOtpStep ? 'Check your email' : 'Forgot password?'}
                    </Text>
                    <Text style={styles.header__sup}>
                        {isOtpStep
                            ? 'Enter the code we emailed you to continue.'
                            : "Enter the email linked to your account and we'll send you a code to reset your password."}
                    </Text>

                    <Banner type="success" message={notice} />
                    <Banner type="error" message={error} />

                    {!isOtpStep ? (
                        <>
                            <Text style={styles.input__label}>Email</Text>
                            <TextInput
                                style={[styles.input, emailError ? styles.input_error : null]}
                                placeholder="you@example.com"
                                placeholderTextColor="#9aa59c"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                autoComplete="email"
                                textContentType="emailAddress"
                                returnKeyType="send"
                                value={email}
                                onChangeText={text => {
                                    setEmail(text);
                                    if (emailError) {
                                        setEmailError('');
                                    }
                                }}
                                onSubmitEditing={handleSendOtp}
                                editable={!isSendingOtp}
                            />
                            {emailError ? (
                                <Text style={styles.field_error}>{emailError}</Text>
                            ) : null}

                            <TouchableOpacity
                                style={[styles.button, isSendingOtp && styles.button_disabled]}
                                onPress={handleSendOtp}
                                disabled={isSendingOtp}
                            >
                                {isSendingOtp ? (
                                    <ActivityIndicator color="white" />
                                ) : (
                                    <Text style={styles.buttonText}>Send code</Text>
                                )}
                            </TouchableOpacity>
                        </>
                    ) : (
                        <>
                            <Text style={styles.input__label}>Verification code</Text>
                            <OtpInput
                                ref={otpRef}
                                numberOfDigits={OTP_LENGTH}
                                type="numeric"
                                autoFocus
                                focusColor="darkgreen"
                                disabled={isVerifyingOtp}
                                onTextChange={text => {
                                    setOtp(text);
                                    if (error) {
                                        setError('');
                                    }
                                }}
                                theme={{
                                    containerStyle: styles.otp_ctr,
                                    pinCodeContainerStyle: styles.otp_box,
                                    focusedPinCodeContainerStyle: styles.otp_box_focused,
                                    pinCodeTextStyle: styles.otp_txt,
                                }}
                            />

                            <TouchableOpacity
                                style={[styles.button, isVerifyingOtp && styles.button_disabled]}
                                onPress={handleVerifyOtp}
                                disabled={isVerifyingOtp}
                            >
                                {isVerifyingOtp ? (
                                    <ActivityIndicator color="white" />
                                ) : (
                                    <Text style={styles.buttonText}>Verify code</Text>
                                )}
                            </TouchableOpacity>

                            <View style={styles.row_actions}>
                                <TouchableOpacity
                                    onPress={handleSendOtp}
                                    disabled={cooldown > 0 || isSendingOtp}
                                >
                                    {isSendingOtp ? (
                                        <ActivityIndicator color="darkgreen" />
                                    ) : (
                                        <Text
                                            style={[styles.link, cooldown > 0 && styles.link_disabled]}
                                        >
                                            {cooldown > 0
                                                ? `Resend code in ${cooldown}s`
                                                : 'Resend code'}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                                <TouchableOpacity onPress={handleChangeEmail}>
                                    <Text style={styles.link}>Change email</Text>
                                </TouchableOpacity>
                            </View>
                            <Text style={styles.hint}>
                                Can't find it? Check your spam or junk folder.
                            </Text>
                        </>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: 'white',
    },
    container: {
        paddingHorizontal: 20,
        paddingTop: 10,
        paddingBottom: 30,
    },
    icon_ctr: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: '#ebf2ed',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 20,
    },
    header: {
        fontSize: 24,
        fontWeight: 'bold',
        color: 'black',
        marginBottom: 8,
    },
    header__sup: {
        fontSize: 15,
        lineHeight: 21,
        color: 'gray',
        marginBottom: 24,
    },
    banner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 12,
        borderRadius: 8,
        marginBottom: 16,
    },
    banner_error: {
        backgroundColor: '#fdecea',
    },
    banner_success: {
        backgroundColor: '#e7f4ea',
    },
    banner_txt: {
        flex: 1,
        fontSize: 14,
        lineHeight: 20,
    },
    banner_txt_error: {
        color: '#b3261e',
    },
    banner_txt_success: {
        color: '#1e6b2f',
    },
    input__label: {
        color: 'black',
        fontWeight: '600',
        marginBottom: 8,
    },
    input: {
        height: 48,
        paddingHorizontal: 15,
        backgroundColor: '#ebf2ed',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'transparent',
        color: 'black',
        fontSize: 16,
    },
    input_error: {
        borderColor: '#b3261e',
    },
    field_error: {
        color: '#b3261e',
        fontSize: 13,
        marginTop: 6,
    },
    button: {
        backgroundColor: 'darkgreen',
        height: 48,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 24,
    },
    button_disabled: {
        opacity: 0.7,
    },
    buttonText: {
        color: 'white',
        fontSize: 16,
        fontWeight: '600',
    },
    otp_ctr: {
        gap: 8,
    },
    otp_box: {
        flex: 1,
        height: 52,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: '#d4ddd6',
        backgroundColor: '#ebf2ed',
    },
    otp_box_focused: {
        borderColor: 'darkgreen',
        borderWidth: 2,
    },
    otp_txt: {
        fontSize: 20,
        fontWeight: '600',
        color: 'black',
    },
    row_actions: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 20,
        minHeight: 24,
    },
    link: {
        color: '#4c7d4d',
        fontSize: 15,
        fontWeight: '600',
    },
    link_disabled: {
        color: '#a3abad',
    },
    hint: {
        color: 'gray',
        fontSize: 13,
        marginTop: 16,
    },
});

export default ForgotPasswd;

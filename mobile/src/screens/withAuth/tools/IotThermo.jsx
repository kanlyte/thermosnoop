import React, { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import {
    useAddDeviceMutation,
    useGetDeviceLogsQuery,
    useGetDevicesQuery,
    useRemoveDeviceMutation,
    useSendDeviceCommandMutation,
} from '../../../redux/apis/iotApi';
import { useGetFarmsQuery } from '../../../redux/apis/baseApi';
import { useSelector } from 'react-redux';
import { selectCurrentUser } from '../../../redux/slices/authSlice';

const POLL_MS = 15000;

// Outputs the app can switch on the device. The firmware must handle
// command 'set_output' with payload { output, state }.
const OUTPUTS = [
    { output: 'fan', label: 'Fan' },
    { output: 'sprinkler', label: 'Sprinkler' },
    { output: 'cooler', label: 'Cooler' },
];

const isOn = value => Boolean(value) && value !== 0;

const formatTime = value => {
    if (!value) return '-';
    return new Date(value).toLocaleString();
};

// Top-level screen: list of saved devices, or one device's details
const IotThermo = () => {
    const [selectedId, setSelectedId] = useState(null);

    if (selectedId) {
        return (
            <DeviceDetail
                deviceId={selectedId}
                onBack={() => setSelectedId(null)}
            />
        );
    }

    return <DeviceList onOpen={setSelectedId} />;
};

const DeviceList = ({ onOpen }) => {
    const [showAdd, setShowAdd] = useState(false);
    const [newId, setNewId] = useState('');
    const [newName, setNewName] = useState('');
    const [farmId, setFarmId] = useState(null);

    const { id: userId } = useSelector(selectCurrentUser);
    const { data: farms = [] } = useGetFarmsQuery(userId, { skip: !userId });
    // default to the first farm until the user picks another
    const chosenFarm = farmId ?? farms[0]?.id ?? null;
    const canSave = Boolean(newId.trim()) && Boolean(chosenFarm);

    const {
        data: devices = [],
        isFetching,
        isLoading,
        isError,
        error,
        refetch,
    } = useGetDevicesQuery(undefined, { pollingInterval: POLL_MS });

    const [addDevice, { isLoading: isAdding }] = useAddDeviceMutation();

    const handleAdd = async () => {
        const result = await addDevice({
            device_id: newId.trim(),
            name: newName.trim(),
            farm_id: chosenFarm,
        });
        if (result?.error) {
            Alert.alert(
                'Could not add device',
                String(result.error.data || 'Please try again'),
            );
            return;
        }
        setNewId('');
        setNewName('');
        setShowAdd(false);
    };

    return (
        <ScrollView
            style={styles.container}
            refreshControl={
                <RefreshControl
                    refreshing={isFetching && !isLoading}
                    onRefresh={refetch}
                />
            }
        >
            <Text style={styles.header}>IoT Thermo</Text>
            <Text style={styles.header__sup}>
                Tap a device to see its readings and controls
            </Text>

            <TouchableOpacity
                style={styles.addBtn}
                onPress={() => setShowAdd(v => !v)}
            >
                <Text style={styles.buttonText}>
                    {showAdd ? 'Cancel' : '+ Add device'}
                </Text>
            </TouchableOpacity>

            {showAdd && (
                <View style={styles.card}>
                    <Text style={styles.input__label}>Farm</Text>
                    {farms.length === 0 ? (
                        <Text style={styles.hint}>
                            You have no farms yet. Add a farm first.
                        </Text>
                    ) : (
                        <View style={styles.chips}>
                            {farms.map(farm => (
                                <TouchableOpacity
                                    key={farm.id}
                                    style={[
                                        styles.chip,
                                        chosenFarm === farm.id && styles.chipActive,
                                    ]}
                                    onPress={() => setFarmId(farm.id)}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            chosenFarm === farm.id && styles.chipTextActive,
                                        ]}
                                    >
                                        {farm.name}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}

                    <Text style={[styles.input__label, { marginTop: 12 }]}>Device ID</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g. 7ovJxYXO"
                        placeholderTextColor={'#c5ccc4'}
                        autoCapitalize="characters"
                        value={newId}
                        onChangeText={setNewId}
                    />
                    <Text style={[styles.input__label, { marginTop: 12 }]}>
                        Name (optional)
                    </Text>
                    <TextInput
                        style={styles.input}
                        placeholder="e.g. Barn 2 thermo"
                        placeholderTextColor={'#c5ccc4'}
                        value={newName}
                        onChangeText={setNewName}
                    />
                    <TouchableOpacity
                        style={[styles.saveBtn, !canSave && { opacity: 0.5 }]}
                        disabled={!canSave || isAdding}
                        onPress={handleAdd}
                    >
                        <Text style={styles.buttonText}>
                            {isAdding ? 'Saving...' : 'Save device'}
                        </Text>
                    </TouchableOpacity>
                </View>
            )}

            {isLoading && (
                <ActivityIndicator color="darkgreen" style={{ marginTop: 20 }} />
            )}

            {isError && (
                <Text style={styles.error}>
                    {String(error?.data || 'Could not load devices')}
                </Text>
            )}

            {!isLoading && !isError && devices.length === 0 && (
                <Text style={styles.hint}>
                    No devices yet. Tap "+ Add device" and enter the ID printed
                    on your thermo.
                </Text>
            )}

            {devices.map(device => (
                <TouchableOpacity
                    key={device.device_id}
                    style={styles.deviceCard}
                    onPress={() => onOpen(device.device_id)}
                >
                    <View style={{ flex: 1 }}>
                        <Text style={styles.deviceTitle}>
                            {device.name || device.device_id}
                        </Text>
                        <Text style={styles.deviceSub}>
                            {device.device_id}
                            {device.farm_name ? ` · ${device.farm_name}` : ''}
                        </Text>
                        <Text style={styles.meta}>
                            {device.last_seen
                                ? `Last seen ${formatTime(device.last_seen)}`
                                : 'No readings yet'}
                        </Text>
                    </View>
                    {device.temp != null && (
                        <View style={styles.deviceReading}>
                            <Text style={styles.deviceTemp}>{device.temp}°C</Text>
                            <Text style={styles.deviceSub}>{device.humidity}%</Text>
                        </View>
                    )}
                </TouchableOpacity>
            ))}
        </ScrollView>
    );
};

const DeviceDetail = ({ deviceId, onBack }) => {
    const {
        data: logs = [],
        isFetching,
        isLoading,
        isError,
        error,
        refetch,
    } = useGetDeviceLogsQuery(
        { deviceId, limit: 30 },
        { pollingInterval: POLL_MS },
    );

    const [sendCommand, { isLoading: isSending }] =
        useSendDeviceCommandMutation();
    const [removeDevice, { isLoading: isRemoving }] =
        useRemoveDeviceMutation();

    const latest = logs[0];

    const handleCommand = async (output, state) => {
        const result = await sendCommand({
            deviceId,
            command: 'set_output',
            payload: { output, state },
        });
        if (result?.error) {
            Alert.alert('Command failed', String(result.error.data));
        } else {
            Alert.alert('Queued', `${output} ${state} sent to the device.`);
        }
    };

    const handleRemove = () => {
        Alert.alert(
            'Remove device?',
            `${deviceId} will be removed from your list. Its readings are kept.`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                        const result = await removeDevice({ deviceId });
                        if (result?.error) {
                            Alert.alert(
                                'Could not remove',
                                String(result.error.data || 'Please try again'),
                            );
                        } else {
                            onBack();
                        }
                    },
                },
            ],
        );
    };

    return (
        <ScrollView
            style={styles.container}
            refreshControl={
                <RefreshControl
                    refreshing={isFetching && !isLoading}
                    onRefresh={refetch}
                />
            }
        >
            <TouchableOpacity style={styles.backBtn} onPress={onBack}>
                <Text style={styles.backText}>‹ All devices</Text>
            </TouchableOpacity>
            <Text style={styles.header}>{deviceId}</Text>
            <Text style={styles.header__sup}>Live readings and controls</Text>

            {isLoading && (
                <ActivityIndicator color="darkgreen" style={{ marginTop: 20 }} />
            )}

            {isError && (
                <Text style={styles.error}>
                    {String(error?.data || 'Could not load device data')}
                </Text>
            )}

            {!isLoading && !isError && !latest && (
                <Text style={styles.hint}>
                    No readings yet. The device will show up here once it sends
                    its first reading.
                </Text>
            )}

            {latest && (
                <>
                    <View style={styles.card}>
                        <Text style={styles.card__title}>Latest reading</Text>
                        <View style={styles.stats}>
                            <Stat label="Temp" value={`${latest.temp ?? '-'}°C`} />
                            <Stat label="Humidity" value={`${latest.humidity ?? '-'}%`} />
                            <Stat label="THI" value={latest.thi ?? '-'} />
                        </View>
                        <Text style={styles.meta}>
                            Status: {latest.thi_status || '-'}
                        </Text>
                        <Text style={styles.meta}>
                            Last seen: {formatTime(latest.createdAt)}
                        </Text>
                        <Text style={styles.meta}>
                            WiFi signal: {latest.wifi_signal ?? '-'} dBm
                        </Text>
                        <View style={styles.outputs}>
                            <OutputBadge label="Cooler" on={isOn(latest.out_cooler)} />
                            <OutputBadge label="Fan" on={isOn(latest.out_fan_speed)} />
                            <OutputBadge label="Heater" on={isOn(latest.out_heater)} />
                            <OutputBadge label="Humidifier" on={isOn(latest.out_humidifier)} />
                            <OutputBadge label="Sprinkler" on={isOn(latest.out_sprinkler)} />
                        </View>
                    </View>

                    <View style={styles.card}>
                        <Text style={styles.card__title}>Controls</Text>
                        {OUTPUTS.map(item => (
                            <View key={item.output} style={styles.controlRow}>
                                <Text style={styles.controlLabel}>{item.label}</Text>
                                <TouchableOpacity
                                    style={[styles.smallBtn, { backgroundColor: 'darkgreen' }]}
                                    disabled={isSending}
                                    onPress={() => handleCommand(item.output, 'on')}
                                >
                                    <Text style={styles.buttonText}>On</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.smallBtn, { backgroundColor: '#99352e' }]}
                                    disabled={isSending}
                                    onPress={() => handleCommand(item.output, 'off')}
                                >
                                    <Text style={styles.buttonText}>Off</Text>
                                </TouchableOpacity>
                            </View>
                        ))}
                    </View>

                    <View style={styles.card}>
                        <Text style={styles.card__title}>Recent readings</Text>
                        {logs.map(log => (
                            <View key={log.id} style={styles.logRow}>
                                <Text style={styles.logTime}>{formatTime(log.createdAt)}</Text>
                                <Text style={styles.logValue}>
                                    {log.temp ?? '-'}°C · {log.humidity ?? '-'}%
                                </Text>
                            </View>
                        ))}
                    </View>
                </>
            )}

            <TouchableOpacity
                style={styles.removeBtn}
                disabled={isRemoving}
                onPress={handleRemove}
            >
                <Text style={styles.buttonText}>
                    {isRemoving ? 'Removing...' : 'Remove device'}
                </Text>
            </TouchableOpacity>
        </ScrollView>
    );
};

const Stat = ({ label, value }) => (
    <View style={styles.stat}>
        <Text style={styles.stat__value}>{value}</Text>
        <Text style={styles.stat__label}>{label}</Text>
    </View>
);

const OutputBadge = ({ label, on }) => (
    <View style={[styles.badge, { backgroundColor: on ? 'darkgreen' : '#EDEDED' }]}>
        <Text style={[styles.badge__text, { color: on ? 'white' : '#666' }]}>
            {label}: {on ? 'ON' : 'OFF'}
        </Text>
    </View>
);

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: 'white',
        padding: 20,
    },
    header: {
        color: 'black',
        fontSize: 30,
        fontWeight: 'bold',
        marginBottom: 5,
    },
    header__sup: {
        marginBottom: 20,
        fontSize: 16,
        color: 'gray',
        fontWeight: '600',
    },
    input__label: {
        fontWeight: 'bold',
        color: 'black',
        marginBottom: 8,
    },
    input: {
        paddingHorizontal: 15,
        paddingVertical: 10,
        backgroundColor: '#ebf2ed',
        borderRadius: 5,
        color: 'black',
    },
    addBtn: {
        backgroundColor: 'darkgreen',
        paddingVertical: 12,
        borderRadius: 5,
        alignItems: 'center',
        marginBottom: 15,
    },
    saveBtn: {
        backgroundColor: 'darkgreen',
        paddingVertical: 12,
        borderRadius: 5,
        alignItems: 'center',
        marginTop: 15,
    },
    chips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    chip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: 'darkgreen',
    },
    chipActive: {
        backgroundColor: 'darkgreen',
    },
    chipText: {
        color: 'darkgreen',
        fontWeight: '600',
    },
    chipTextActive: {
        color: 'white',
    },
    removeBtn: {
        backgroundColor: '#99352e',
        paddingVertical: 12,
        borderRadius: 5,
        alignItems: 'center',
        marginBottom: 30,
    },
    backBtn: {
        marginBottom: 10,
    },
    backText: {
        color: 'darkgreen',
        fontSize: 16,
        fontWeight: '700',
    },
    buttonText: {
        color: 'white',
        fontWeight: '700',
    },
    hint: {
        color: 'gray',
        marginTop: 10,
    },
    error: {
        color: '#99352e',
        marginTop: 10,
    },
    deviceCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#dedcdc',
        borderRadius: 10,
        padding: 16,
        marginBottom: 12,
    },
    deviceTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: 'black',
    },
    deviceSub: {
        color: '#888',
        marginBottom: 4,
    },
    deviceReading: {
        alignItems: 'flex-end',
        marginLeft: 10,
    },
    deviceTemp: {
        fontSize: 22,
        fontWeight: 'bold',
        color: 'black',
    },
    card: {
        borderWidth: 1,
        borderColor: '#dedcdc',
        borderRadius: 10,
        padding: 16,
        marginBottom: 20,
    },
    card__title: {
        fontSize: 18,
        fontWeight: '700',
        color: 'black',
        marginBottom: 12,
    },
    stats: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    stat: {
        alignItems: 'center',
        flex: 1,
    },
    stat__value: {
        fontSize: 26,
        fontWeight: 'bold',
        color: 'black',
    },
    stat__label: {
        color: '#888',
        fontWeight: '600',
    },
    meta: {
        color: '#444',
        marginBottom: 4,
    },
    outputs: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 10,
    },
    badge: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 5,
    },
    badge__text: {
        fontSize: 12,
        fontWeight: '600',
    },
    controlRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 10,
    },
    controlLabel: {
        flex: 1,
        fontSize: 16,
        color: 'black',
    },
    smallBtn: {
        paddingHorizontal: 18,
        paddingVertical: 8,
        borderRadius: 5,
    },
    logRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 6,
        borderBottomWidth: 0.5,
        borderBottomColor: '#eee',
    },
    logTime: {
        color: '#666',
        flex: 1,
        marginRight: 8,
    },
    logValue: {
        color: 'black',
        fontWeight: '600',
    },
});

export default IotThermo;

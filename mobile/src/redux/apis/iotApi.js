import { createApi } from '@reduxjs/toolkit/query/react';
import { axiosIot } from '../../services/axiosService';

const LOGS_TAG = 'iot_logs';
const DEVICES_TAG = 'iot_devices';

// Talks to the IoT thermo server (separate from the farm API in baseApi.js)
export const iotApi = createApi({
    reducerPath: 'iotApi',
    baseQuery: async config => {
        try {
            const response = await axiosIot(config);
            return { data: response.data };
        } catch (error) {
            const body = error?.response?.data;
            return {
                error: {
                    status: error?.response?.status,
                    data:
                        body?.data ??
                        body?.message ??
                        'Could not reach the IoT server',
                    isNetworkError: !error?.response,
                },
            };
        }
    },
    tagTypes: [LOGS_TAG, DEVICES_TAG],
    endpoints: build => ({
        // newest readings first
        getDeviceLogs: build.query({
            query: ({ deviceId, limit = 30 }) => ({
                url: `/iot/logs/${encodeURIComponent(deviceId)}`,
                method: 'GET',
                params: { limit },
            }),
            transformResponse: response => response?.result ?? [],
            providesTags: (_, __, args) => [{ type: LOGS_TAG, id: args.deviceId }],
        }),

        // queue a command, e.g. { command: 'set_output', payload: { output: 'fan', state: 'on' } }
        sendDeviceCommand: build.mutation({
            query: ({ deviceId, command, payload }) => ({
                url: '/iot/command',
                method: 'POST',
                data: { device_id: deviceId, command, payload },
            }),
            transformResponse: response => response?.result,
        }),

        // registered devices, newest first, with their latest reading
        getDevices: build.query({
            query: () => ({ url: '/iot/devices', method: 'GET' }),
            transformResponse: response => response?.result ?? [],
            providesTags: [{ type: DEVICES_TAG, id: 'LIST' }],
        }),

        addDevice: build.mutation({
            query: ({ device_id, name, farm_id }) => ({
                url: '/iot/devices',
                method: 'POST',
                data: { device_id, name, farm_id },
            }),
            invalidatesTags: [{ type: DEVICES_TAG, id: 'LIST' }],
        }),

        removeDevice: build.mutation({
            query: ({ deviceId }) => ({
                url: `/iot/devices/${encodeURIComponent(deviceId)}`,
                method: 'DELETE',
            }),
            invalidatesTags: [{ type: DEVICES_TAG, id: 'LIST' }],
        }),
    }),
});

export const {
    useGetDeviceLogsQuery,
    useSendDeviceCommandMutation,
    useGetDevicesQuery,
    useAddDeviceMutation,
    useRemoveDeviceMutation,
} = iotApi;

import * as ImagePicker from 'expo-image-picker';

import { pickToRead } from '../pickImage';

jest.mock('../phoneFiles', () => ({ keepFile: (uri: string) => uri }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
const mockResize = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => ({
      resize: mockResize,
      renderAsync: async () => ({
        saveAsync: async () => ({ uri: `${uri}.jpg`, base64: `data-${uri}` }),
      }),
    }),
  },
}));

const photo = (uri: string, width: number) => ({ uri, width, height: 1000 });

describe('photos to be read by the server', () => {
  test('never more than the limit, made small, already in base64', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [photo('a', 4000), photo('b', 800), photo('c', 800)],
    } as never);
    expect(await pickToRead('library', 2)).toEqual([
      { uri: 'a.jpg', data: 'data-a' },
      { uri: 'b.jpg', data: 'data-b' },
    ]);
    expect(mockResize).toHaveBeenCalledTimes(1);
    expect(mockResize).toHaveBeenCalledWith({ width: 1600, height: 400 });
  });

  test('no camera allowed, or nothing chosen: an empty list', async () => {
    jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
      granted: false,
    } as never);
    expect(await pickToRead('camera', 6)).toEqual([]);
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: true,
      assets: null,
    } as never);
    expect(await pickToRead('library', 6)).toEqual([]);
  });
});

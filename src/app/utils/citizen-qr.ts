import { CitizenData } from '../models/candidate';

const CURRENT_ID_PATTERN = /^\d{12}$/;
const OLD_ID_PATTERN = /^\d{9,12}$/;

function parseVietnameseDate(value: string, label: string): string {
  if (!/^\d{8}$/.test(value)) {
    throw new Error(`${label} trong mã QR không đúng định dạng.`);
  }

  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const year = Number(value.slice(4, 8));
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`${label} trong mã QR không hợp lệ.`);
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function required(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) {
    throw new Error(`Mã QR thiếu ${label}.`);
  }
  return normalized;
}

export function parseCitizenQr(rawValue: string): CitizenData {
  const fields = rawValue.trim().split('|').map((value) => value.trim());
  if (fields.length !== 11) {
    throw new Error('Mã QR CCCD không đúng cấu trúc được hỗ trợ.');
  }

  const [citizenId, oldCitizenId, fullName, dob, gender, address, issuedDate] = fields;
  const normalizedCitizenId = required(citizenId, 'số CCCD');
  const normalizedOldCitizenId = oldCitizenId.trim();

  if (!CURRENT_ID_PATTERN.test(normalizedCitizenId)) {
    throw new Error('Số CCCD trong mã QR phải gồm 12 chữ số.');
  }
  if (normalizedOldCitizenId && !OLD_ID_PATTERN.test(normalizedOldCitizenId)) {
    throw new Error('Số giấy tờ cũ trong mã QR không hợp lệ.');
  }

  return {
    citizenId: normalizedCitizenId,
    oldCitizenId: normalizedOldCitizenId,
    fullName: required(fullName, 'họ và tên'),
    dateOfBirth: parseVietnameseDate(required(dob, 'ngày sinh'), 'Ngày sinh'),
    gender: required(gender, 'giới tính'),
    address: required(address, 'địa chỉ'),
    issuedDate: parseVietnameseDate(required(issuedDate, 'ngày cấp'), 'Ngày cấp'),
  };
}

import { parseCitizenQr } from './citizen-qr';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function expectThrow(action: () => unknown, message: string): void {
  let threw = false;
  try { action(); } catch { threw = true; }
  assert(threw, message);
}

const parsed = parseCitizenQr(
  '001203004567|123456789|NGUYEN VAN A|02031995|Nam|Hung Yen|15082021',
);
assert(parsed.citizenId === '001203004567', 'citizenId must be parsed');
assert(parsed.oldCitizenId === '123456789', 'oldCitizenId must be parsed');
assert(parsed.dateOfBirth === '1995-03-02', 'dateOfBirth must be ISO');
assert(parsed.issuedDate === '2021-08-15', 'issuedDate must be ISO');

const withoutOldId = parseCitizenQr(
  '001203004567||NGUYEN THI B|31121999|Nữ|Ha Noi|01012022',
);
assert(withoutOldId.oldCitizenId === '', 'oldCitizenId may be empty');

expectThrow(
  () => parseCitizenQr('00120300456|123456789|A|02031995|Nam|X|15082021'),
  'invalid citizenId must be rejected',
);
expectThrow(
  () => parseCitizenQr('001203004567|123456789|A|31021995|Nam|X|15082021'),
  'invalid calendar date must be rejected',
);
expectThrow(
  () => parseCitizenQr('not-a-supported-qr'),
  'unsupported QR payload must be rejected',
);

console.log('5/5 citizen QR parser checks passed.');

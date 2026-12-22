import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const SALT_LENGTH = 16;

export async function hashPassword(password) {
  if (typeof password !== 'string') {
    throw new TypeError('Password must be a string.');
  }
  const salt = randomBytes(SALT_LENGTH);
  const derivedKey = await scrypt(password, salt, KEY_LENGTH, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
  });
  return [
    'scrypt',
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString('base64url'),
    derivedKey.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password, encodedHash) {
  if (typeof password !== 'string' || typeof encodedHash !== 'string') {
    return false;
  }

  const [algorithm, costText, blockSizeText, parallelizationText, saltText, keyText, extra] =
    encodedHash.split('$');
  const cost = Number(costText);
  const blockSize = Number(blockSizeText);
  const parallelization = Number(parallelizationText);
  if (
    algorithm !== 'scrypt'
    || extra !== undefined
    || !Number.isSafeInteger(cost)
    || cost < 2
    || cost > 1048576
    || !Number.isSafeInteger(blockSize)
    || blockSize < 1
    || blockSize > 32
    || !Number.isSafeInteger(parallelization)
    || parallelization < 1
    || parallelization > 16
    || typeof saltText !== 'string'
    || typeof keyText !== 'string'
  ) {
    return false;
  }

  let salt;
  let expectedKey;
  try {
    salt = Buffer.from(saltText, 'base64url');
    expectedKey = Buffer.from(keyText, 'base64url');
  } catch {
    return false;
  }
  if (salt.length !== SALT_LENGTH || expectedKey.length !== KEY_LENGTH) {
    return false;
  }

  const actualKey = await scrypt(password, salt, KEY_LENGTH, {
    N: cost,
    r: blockSize,
    p: parallelization,
  });
  return timingSafeEqual(expectedKey, actualKey);
}

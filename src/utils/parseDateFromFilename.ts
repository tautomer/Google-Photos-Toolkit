/**
 * Date parser utility inspired by exiftool's approach.
 *
 * Extracts date/time from filenames using a sequential digit extraction algorithm:
 * 1. First 4 consecutive digits → Year (YYYY)
 * 2. Next 2 digits → Month (MM)
 * 3. Next 2 digits → Day (DD)
 * 4. Next 2 digits → Hour (HH) [optional]
 * 5. Next 2 digits → Minute (MM) [optional]
 * 6. Next 2 digits → Second (SS) [optional]
 *
 * This is separator-agnostic, meaning any non-digit characters between
 * numbers are ignored (e.g., "2023-05-15", "20230515", "2023_05_15" all work).
 *
 * @example
 * parseDateFromFilename("IMG_20230515_143022.jpg") // → 2023-05-15T14:30:22
 * parseDateFromFilename("Screenshot_2023-05-15-14-30-22.png") // → 2023-05-15T14:30:22
 * parseDateFromFilename("photo_20230515.jpg") // → 2023-05-15T00:00:00
 */

export interface ParsedDate {
  /** Timestamp in epoch milliseconds */
  timestamp: number;
  /** Year extracted from filename */
  year: number;
  /** Month extracted from filename (1-12) */
  month: number;
  /** Day extracted from filename (1-31) */
  day: number;
  /** Hour extracted from filename (0-23), defaults to 0 */
  hour: number;
  /** Minute extracted from filename (0-59), defaults to 0 */
  minute: number;
  /** Second extracted from filename (0-59), defaults to 0 */
  second: number;
}

/**
 * Regex patterns for extracting dates from filenames.
 * Ordered from most specific to least specific to avoid false positives.
 */
interface DatePattern {
  regex: RegExp;
  type: 'standard' | 'dot_no_seconds' | 'macos' | 'wows' | 'epoch_ms' | 'epoch_s' | 'date_only';
}

const FILENAME_DATE_PATTERNS: DatePattern[] = [
  // 1. Standard: 20211116174529 or 2021-11-16_174529 or DJI_20220727_101628
  { regex: /(\d{4})[-_]?(\d{2})[-_]?(\d{2})[-_ ]?(\d{2})(\d{2})(\d{2})/, type: 'standard' },
  // 1.5. Fully Separated: Screenshot_2016-01-15-20-28-30_402030.jpg
  { regex: /(\d{4})[-_](\d{2})[-_](\d{2})[-_](\d{2})[-_](\d{2})[-_](\d{2})/, type: 'standard' },
  // 2. ReLive / Dot separated: 2020.04.19-11.30
  { regex: /(\d{4})\.(\d{2})\.(\d{2})[-_](\d{2})\.(\d{2})/, type: 'dot_no_seconds' },
  // 3. NVIDIA / Space separated
  { regex: /(\d{4})\.(\d{2})\.(\d{2})\s-\s(\d{2})\.(\d{2})\.(\d{2})/, type: 'standard' },
  // 4. macOS: "Screenshot 2023-05-15 at 2.30.45 PM"
  { regex: /(\d{4})-(\d{2})-(\d{2})\s+at\s+(\d{1,2})\.(\d{2})\.(\d{2})\s+(AM|PM)/i, type: 'macos' },
  // 5. Dashcam: 2023-05-15 14h 30m 45s
  { regex: /(\d{4})-(\d{2})-(\d{2})\s(\d{2})h\s(\d{2})m\s(\d{2})s/, type: 'standard' },
  // 6. WoWS style: shot-23.05.15_14.30.45
  { regex: /shot-(\d{2})\.(\d{2})\.(\d{2})_(\d{2})\.(\d{2})\.(\d{2})/, type: 'wows' },
  // 7. Epoch Milliseconds: 13-digit number (lookaround to avoid partial matches, allow separators)
  { regex: /(?:^|[^0-9])(\d{13})(?:[^0-9]|$)/, type: 'epoch_ms' },
  // 8. Epoch Seconds: 10-digit number (lookaround to avoid partial matches, allow separators)
  { regex: /(?:^|[^0-9])(\d{10})(?:[^0-9]|$)/, type: 'epoch_s' },
  // 9. Date only: 2023-05-15.jpg
  { regex: /^(\d{4})-(\d{2})-(\d{2})\.[a-zA-Z0-9]+$/, type: 'date_only' },
];

/**
 * Parse date using regex patterns (more precise than digit extraction).
 */
function tryParseWithPatterns(filename: string): ParsedDate | null {
  const baseName = filename.replace(/^.*[\\/]/, '');

  for (const pattern of FILENAME_DATE_PATTERNS) {
    const match = baseName.match(pattern.regex);
    if (!match) continue;

    try {
      let result: ParsedDate | null = null;

      switch (pattern.type) {
        case 'standard':
          result = parseStandardFormat(match);
          break;
        case 'dot_no_seconds':
          result = parseDotNoSecondsFormat(match);
          break;
        case 'macos':
          result = parseMacOSFormat(match);
          break;
        case 'wows':
          result = parseWoWSFormat(match);
          break;
        case 'epoch_ms':
          result = parseEpochMs(match);
          break;
        case 'epoch_s':
          result = parseEpochS(match);
          break;
        case 'date_only':
          result = parseDateOnly(match);
          break;
      }

      if (result) return result;
    } catch (e) {
      // Invalid date, continue to next pattern
      continue;
    }
  }

  return null;
}

/**
 * Parse standard format: YYYY-MM-DD HH:MM:SS (with various separators).
 */
function parseStandardFormat(match: RegExpMatchArray): ParsedDate | null {
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);

  if (!isValidDate(year, month, day, hour, minute, second)) return null;

  const date = new Date(year, month - 1, day, hour, minute, second);
  return { timestamp: date.getTime(), year, month, day, hour, minute, second };
}

/**
 * Parse dot format without seconds: 2020.04.19-11.30
 */
function parseDotNoSecondsFormat(match: RegExpMatchArray): ParsedDate | null {
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = 0;

  if (!isValidDate(year, month, day, hour, minute, second)) return null;

  const date = new Date(year, month - 1, day, hour, minute, second);
  return { timestamp: date.getTime(), year, month, day, hour, minute, second };
}

/**
 * Parse macOS format with AM/PM: "2023-05-15 at 2.30.45 PM"
 */
function parseMacOSFormat(match: RegExpMatchArray): ParsedDate | null {
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  let hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);
  const ampm = match[7].toUpperCase();

  // Convert 12-hour to 24-hour format
  if (ampm === 'PM' && hour !== 12) {
    hour += 12;
  } else if (ampm === 'AM' && hour === 12) {
    hour = 0;
  }

  if (!isValidDate(year, month, day, hour, minute, second)) return null;

  const date = new Date(year, month - 1, day, hour, minute, second);
  return { timestamp: date.getTime(), year, month, day, hour, minute, second };
}

/**
 * Parse WoWS format: shot-23.05.15_14.30.45 (YY.MM.DD_HH.MM.SS)
 */
function parseWoWSFormat(match: RegExpMatchArray): ParsedDate | null {
  // Assume 20xx for 2-digit year
  const year = 2000 + parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);

  if (!isValidDate(year, month, day, hour, minute, second)) return null;

  const date = new Date(year, month - 1, day, hour, minute, second);
  return { timestamp: date.getTime(), year, month, day, hour, minute, second };
}

/**
 * Parse epoch milliseconds.
 * Validates that the timestamp results in a reasonable date (1970-2038).
 * Using 2038 as the upper limit reduces false positives while covering all practical use cases.
 */
function parseEpochMs(match: RegExpMatchArray): ParsedDate | null {
  const timestamp = parseInt(match[1], 10);
  const date = new Date(timestamp);

  // Validate: check if it's a reasonable date
  // Unix epoch starts 1970-01-01
  // Upper limit: 2038-01-19 (32-bit timestamp limit) - practical and avoids false positives
  const year = date.getFullYear();
  if (year < 1970 || year > 2038) return null;

  // Additional sanity check: make sure the date is valid
  if (isNaN(date.getTime())) return null;

  return {
    timestamp,
    year,
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

/**
 * Parse epoch seconds.
 * Validates that the timestamp results in a reasonable date (1970-2038).
 * Using 2038 as the upper limit reduces false positives while covering all practical use cases.
 */
function parseEpochS(match: RegExpMatchArray): ParsedDate | null {
  const timestamp = parseInt(match[1], 10) * 1000;
  const date = new Date(timestamp);

  // Validate: check if it's a reasonable date
  // Unix epoch starts 1970-01-01
  // Upper limit: 2038-01-19 (32-bit timestamp limit) - practical and avoids false positives
  const year = date.getFullYear();
  if (year < 1970 || year > 2038) return null;

  // Additional sanity check: make sure the date is valid
  if (isNaN(date.getTime())) return null;

  return {
    timestamp,
    year,
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}

/**
 * Parse date-only format: 2023-05-15.jpg
 */
function parseDateOnly(match: RegExpMatchArray): ParsedDate | null {
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = 0;
  const minute = 0;
  const second = 0;

  if (!isValidDate(year, month, day, hour, minute, second)) return null;

  const date = new Date(year, month - 1, day, hour, minute, second);
  return { timestamp: date.getTime(), year, month, day, hour, minute, second };
}

/**
 * Extract all digit sequences from a string.
 * Returns an array of { value: string, index: number } objects.
 */
function extractDigitSequences(str: string): Array<{ value: string; index: number }> {
  const sequences: Array<{ value: string; index: number }> = [];
  const regex = /\d+/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(str)) !== null) {
    sequences.push({ value: match[0], index: match.index });
  }

  return sequences;
}

/**
 * Validate that the extracted values form a valid date.
 */
function isValidDate(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  // Basic range checks
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23) return false;
  if (minute < 0 || minute > 59) return false;
  if (second < 0 || second > 59) return false;

  // Check if the date is actually valid (handles Feb 30, etc.)
  const date = new Date(year, month - 1, day, hour, minute, second);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day &&
    date.getHours() === hour &&
    date.getMinutes() === minute &&
    date.getSeconds() === second
  );
}

/**
 * Parse a date from a filename using pattern matching first, then fallback to digit extraction.
 *
 * The algorithm:
 * 1. Try specific regex patterns (handles special formats like macOS, epoch, etc.)
 * 2. Fallback to exiftool's sequential digit extraction approach:
 *    a. Extract all digit sequences from the filename
 *    b. Find a 4-digit sequence that could be a valid year (1900-2100)
 *    c. Look for subsequent 2-digit sequences for month, day, hour, minute, second
 *    d. Validate the resulting date
 *
 * @param filename - The filename to parse (can include path and extension)
 * @returns ParsedDate object if a valid date was found, null otherwise
 */
export function parseDateFromFilename(filename: string): ParsedDate | null {
  // First, try specific regex patterns (more precise)
  const patternResult = tryParseWithPatterns(filename);
  if (patternResult) return patternResult;

  // Fallback to generic digit extraction (catches edge cases)
  const baseName = filename.replace(/^.*[\\/]/, '');
  const sequences = extractDigitSequences(baseName);

  if (sequences.length === 0) return null;

  // Try different starting points for the year
  for (let startIdx = 0; startIdx < sequences.length; startIdx++) {
    const result = tryParseFromSequence(sequences, startIdx);
    if (result) return result;
  }

  return null;
}

/**
 * Try to parse a date starting from a specific sequence index.
 */
function tryParseFromSequence(
  sequences: Array<{ value: string; index: number }>,
  startIdx: number
): ParsedDate | null {
  const firstSeq = sequences[startIdx];

  // Case 1: First sequence is exactly 4 digits (year)
  if (firstSeq.value.length === 4) {
    return tryParseWithSeparateComponents(sequences, startIdx);
  }

  // Case 2: First sequence is 8 digits (YYYYMMDD) - look for separate time sequence
  if (firstSeq.value.length === 8) {
    const dateResult = tryParseConcatenatedFormat(firstSeq.value);
    if (dateResult && startIdx + 1 < sequences.length) {
      // Check if next sequence could be time (HHMMSS or 6 digits)
      const nextSeq = sequences[startIdx + 1];
      if (nextSeq.value.length === 6) {
        const timeResult = tryParseTimeSequence(nextSeq.value);
        if (timeResult) {
          // Combine date and time
          const fullDate = new Date(
            dateResult.year,
            dateResult.month - 1,
            dateResult.day,
            timeResult.hour,
            timeResult.minute,
            timeResult.second
          );
          return {
            ...dateResult,
            hour: timeResult.hour,
            minute: timeResult.minute,
            second: timeResult.second,
            timestamp: fullDate.getTime(),
          };
        }
      }
    }
    return dateResult;
  }

  // Case 3: First sequence is 14 digits (YYYYMMDDHHMMSS)
  if (firstSeq.value.length === 14) {
    return tryParseConcatenatedFormat(firstSeq.value);
  }

  // Case 4: First sequence is more than 8 but less than 14 digits
  if (firstSeq.value.length > 8 && firstSeq.value.length < 14) {
    return tryParseConcatenatedFormat(firstSeq.value);
  }

  return null;
}

/**
 * Parse time from a 6-digit sequence (HHMMSS).
 */
function tryParseTimeSequence(digits: string): { hour: number; minute: number; second: number } | null {
  if (digits.length !== 6) return null;

  const hour = parseInt(digits.substring(0, 2), 10);
  const minute = parseInt(digits.substring(2, 4), 10);
  const second = parseInt(digits.substring(4, 6), 10);

  // Validate time components
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  if (second < 0 || second > 59) return null;

  return { hour, minute, second };
}

/**
 * Parse date when digits are in a single concatenated sequence.
 * Handles formats like: 20230515, 20230515143022
 */
function tryParseConcatenatedFormat(digits: string): ParsedDate | null {
  if (digits.length < 8) return null;

  const year = parseInt(digits.substring(0, 4), 10);
  const month = parseInt(digits.substring(4, 6), 10);
  const day = parseInt(digits.substring(6, 8), 10);

  let hour = 0;
  let minute = 0;
  let second = 0;

  if (digits.length >= 10) {
    hour = parseInt(digits.substring(8, 10), 10);
  }
  if (digits.length >= 12) {
    minute = parseInt(digits.substring(10, 12), 10);
  }
  if (digits.length >= 14) {
    second = parseInt(digits.substring(12, 14), 10);
  }

  if (!isValidDate(year, month, day, hour, minute, second)) {
    return null;
  }

  const date = new Date(year, month - 1, day, hour, minute, second);

  return {
    timestamp: date.getTime(),
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

/**
 * Parse date when components are separated (e.g., 2023-05-15-14-30-22).
 */
function tryParseWithSeparateComponents(
  sequences: Array<{ value: string; index: number }>,
  yearIdx: number
): ParsedDate | null {
  if (yearIdx >= sequences.length) return null;

  const yearSeq = sequences[yearIdx];

  // Year must be exactly 4 digits
  if (yearSeq.value.length !== 4) return null;

  const year = parseInt(yearSeq.value, 10);
  if (year < 1900 || year > 2100) return null;

  // Look for subsequent components
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let foundMonth = false;
  let foundDay = false;

  // Process remaining sequences
  let seqIdx = yearIdx + 1;

  // Month
  if (seqIdx < sequences.length) {
    const monthVal = extractTwoDigitValue(sequences[seqIdx].value);
    if (monthVal !== null && monthVal >= 1 && monthVal <= 12) {
      month = monthVal;
      foundMonth = true;
      seqIdx++;
    }
  }

  // Day
  if (foundMonth && seqIdx < sequences.length) {
    const dayVal = extractTwoDigitValue(sequences[seqIdx].value);
    if (dayVal !== null && dayVal >= 1 && dayVal <= 31) {
      day = dayVal;
      foundDay = true;
      seqIdx++;
    }
  }

  // Hour
  if (foundDay && seqIdx < sequences.length) {
    const hourVal = extractTwoDigitValue(sequences[seqIdx].value);
    if (hourVal !== null && hourVal >= 0 && hourVal <= 23) {
      hour = hourVal;
      seqIdx++;
    }
  }

  // Minute
  if (seqIdx < sequences.length && hour > 0) {
    const minuteVal = extractTwoDigitValue(sequences[seqIdx].value);
    if (minuteVal !== null && minuteVal >= 0 && minuteVal <= 59) {
      minute = minuteVal;
      seqIdx++;
    }
  }

  // Second
  if (seqIdx < sequences.length && minute > 0) {
    const secondVal = extractTwoDigitValue(sequences[seqIdx].value);
    if (secondVal !== null && secondVal >= 0 && secondVal <= 59) {
      second = secondVal;
    }
  }

  // Must have at least year, month, and day
  if (!foundMonth || !foundDay) return null;

  if (!isValidDate(year, month, day, hour, minute, second)) {
    return null;
  }

  const date = new Date(year, month - 1, day, hour, minute, second);

  return {
    timestamp: date.getTime(),
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

/**
 * Extract a 2-digit value from a sequence.
 * If the sequence is longer, only the first 2 digits are used.
 */
function extractTwoDigitValue(seq: string): number | null {
  if (seq.length < 2) return null;
  const val = parseInt(seq.substring(0, 2), 10);
  return isNaN(val) ? null : val;
}

/**
 * Format a ParsedDate as an ISO-like string for display.
 */
export function formatParsedDate(parsed: ParsedDate): string {
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${parsed.year}-${pad(parsed.month)}-${pad(parsed.day)} ${pad(parsed.hour)}:${pad(parsed.minute)}:${pad(parsed.second)}`;
}

import { describe, expect, it } from 'vitest';
import { detectVulgarLanguage } from './moderation.service.js';

describe('detectVulgarLanguage', () => {
  it('flags all primary banned words', () => {
    for (const word of ['bhanchod', 'kutta', 'dalla', 'beghairat']) {
      const result = detectVulgarLanguage(`you are a ${word}`);
      expect(result.isVulgar, `expected "${word}" to be flagged`).toBe(true);
    }
  });

  it('flags typo variants accurately', () => {
    const cases: Array<[string, string]> = [
      ['baggerat', 'beghairat'],
      ['bhenchod', 'bhanchod'],
      ['kuta', 'kutta'],
      ['dala', 'dalla'],
    ];

    for (const [typo, expected] of cases) {
      const result = detectVulgarLanguage(`stop being a ${typo}`);
      expect(result.isVulgar, `expected typo "${typo}" to be flagged`).toBe(true);
      expect(result.matchedWord).toBe(expected);
    }
  });

  it('flags leetspeak, punctuation, and repeated-character obfuscation', () => {
    const obfuscated = [
      'k.u.t.t.a',
      'kuuuuttttaaaa',
      'b3gh41r4t',
      'sh!t',
      'f.u.c.k',
      'm@d@rch0d',
      'b1tch',
      '$h1t',
    ];

    for (const sample of obfuscated) {
      expect(
        detectVulgarLanguage(sample).isVulgar,
        `expected obfuscated "${sample}" to be flagged`,
      ).toBe(true);
    }
  });

  it('flags additional English and Roman Urdu trash-talk words', () => {
    const extras = [
      'madarchod',
      'harami',
      'chutiya',
      'kanjar',
      'bakwas',
      'fuck',
      'shit',
      'bitch',
      'asshole',
      'bastard',
      'motherfucker',
      'dick',
      'pussy',
      'cunt',
    ];

    for (const word of extras) {
      expect(
        detectVulgarLanguage(`hey ${word}`).isVulgar,
        `expected "${word}" to be flagged`,
      ).toBe(true);
    }
  });

  it('does not flag benign normal words', () => {
    const benign = [
      'hello',
      'better',
      'data',
      'call',
      'hello everyone, let us check the data and make this better',
      'I will call you in class after we pass the sheet',
      'great assistant button compass good morning',
    ];

    for (const text of benign) {
      expect(
        detectVulgarLanguage(text).isVulgar,
        `expected benign "${text}" NOT to be flagged`,
      ).toBe(false);
    }
  });
});

import { expect, test } from 'vitest';
import { loadCsv, validateFields } from './Analyzer';

test('validates numeric transaction features without replacing missing values', () => {
  expect(validateFields(['Amount', 'V1'], {Amount: '0', V1: '-0.5'})).toEqual({Amount: 0, V1: -.5});
  expect(() => validateFields(['Amount'], {Amount: ''})).toThrow('finite numeric');
  expect(() => validateFields(['Time'], {Time: '-2'})).toThrow('nonnegative');
});

test('parses CSV with reordered headers, and rejects undocumented columns', () => {
  expect(loadCsv('V1,Amount\n-0.8,20\n', ['Amount', 'V1'])).toEqual([{Amount: 20, V1: -.8}]);
  expect(() => loadCsv('V1,Amount,Class\n0,10,1', ['V1', 'Amount'])).toThrow('exactly');
});

test('warns about invalid rows and enforces the batch limit', () => {
  expect(() => loadCsv('Amount\n-1', ['Amount'])).toThrow('CSV row 2');
  expect(() => loadCsv('Amount\n' + '1\n'.repeat(101), ['Amount'])).toThrow('1–100');
});

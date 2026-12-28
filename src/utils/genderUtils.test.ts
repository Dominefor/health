import test from 'node:test';
import assert from 'node:assert/strict';
import { getGenderCopy } from './genderUtils';

test('getGenderCopy returns female wording by default and for female', () => {
  const defaultCopy = getGenderCopy();
  const femaleCopy = getGenderCopy('female');

  assert.equal(defaultCopy.takenButton, femaleCopy.takenButton);
  assert.equal(defaultCopy.repeatIfNotTakenLabel, femaleCopy.repeatIfNotTakenLabel);
  assert.equal(defaultCopy.alarmRepeatHint(10), femaleCopy.alarmRepeatHint(10));
  assert.equal(defaultCopy.skipReasonPlaceholder, femaleCopy.skipReasonPlaceholder);
  assert.equal(defaultCopy.addressNamePlaceholder, femaleCopy.addressNamePlaceholder);
  assert.equal(defaultCopy.demoSkipReason, femaleCopy.demoSkipReason);
  assert.equal(femaleCopy.takenButton, 'Выпила');
  assert.ok(femaleCopy.repeatIfNotTakenLabel.includes('Выпила'));
  assert.ok(femaleCopy.alarmRepeatHint(10).includes('Выпила'));
  assert.ok(femaleCopy.alarmRepeatHint(10).includes('10 мин'));
  assert.ok(femaleCopy.skipReasonPlaceholder.includes('забыла'));
  assert.equal(femaleCopy.addressNamePlaceholder, 'Валентина Ивановна');
});

test('getGenderCopy returns male wording for male', () => {
  const maleCopy = getGenderCopy('male');

  assert.equal(maleCopy.takenButton, 'Выпил');
  assert.ok(maleCopy.repeatIfNotTakenLabel.includes('Выпил'));
  assert.ok(maleCopy.alarmRepeatHint(15).includes('Выпил'));
  assert.ok(maleCopy.alarmRepeatHint(15).includes('15 мин'));
  assert.ok(maleCopy.skipReasonPlaceholder.includes('забыл'));
  assert.equal(maleCopy.addressNamePlaceholder, 'Иван Петрович');
});

import { describe, it, expect } from 'vitest';
import { templateSettings } from './pageTemplate';
import { createMetadata } from './documentDefaults';

describe('page templates', () => {
  it('keeps company and sheet settings, never what belongs to one project', () => {
    const settings = templateSettings({ ...createMetadata('en'), companyName: 'Acme', paperSize: 'A3', customerName: 'Bob', documentNo: 'X-1', hideBom: true });
    expect(settings).toMatchObject({ companyName: 'Acme', paperSize: 'A3', docLanguage: 'en', hideBom: true });
    for (const own of ['projectName', 'customerName', 'documentNo', 'revision', 'date', 'revisions', 'externalParts'])
      expect(settings).not.toHaveProperty(own);
  });
  it('does not share objects with the project it came from', () => {
    const metadata = { ...createMetadata('tr'), customFields: [{ id: '1', label: 'a', value: 'b' }] };
    const settings = templateSettings(metadata);
    metadata.customFields[0].value = 'changed';
    expect(settings.customFields![0].value).toBe('b');
  });
});

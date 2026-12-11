import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import '../i18n';
import { ErrorScreen } from './ErrorScreen';

const Boom = (): null => { throw new Error('boom'); };

test('a crash shows a message and a reload button, not a blank window', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<ErrorScreen><Boom /></ErrorScreen>);
  expect(screen.getByRole('alert').textContent).toContain('Bir hata oluştu');
  expect(screen.getByRole('button', { name: 'Yeniden başlat' })).toBeTruthy();
});

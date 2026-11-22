import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mensajeErrorEnvio, mensajeErrorCodigo, loginView, MSG_ESPERA, MSG_USA_GOOGLE } from '../../src/ui/login.js';
import { ApiError, toApiError } from '../../src/lib/api.js';

test('toApiError conserva status y código original', () => {
  const e = toApiError({ status: 429, name: 'AuthApiError', code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' });
  assert.equal(e.code, 'server');
  assert.equal(e.status, 429);
  assert.equal(e.reason, 'over_email_send_rate_limit');
});

test('envío de código: límite de tasa -> esperar un minuto', () => {
  assert.equal(mensajeErrorEnvio(toApiError({ status: 429, name: 'AuthApiError', message: 'x' })), MSG_ESPERA);
  assert.equal(mensajeErrorEnvio(toApiError({ status: 400, name: 'AuthApiError', message: 'Email rate limit exceeded' })), MSG_ESPERA);
  assert.equal(mensajeErrorCodigo(toApiError({ status: 429, name: 'AuthApiError', message: 'Too many requests' })), MSG_ESPERA);
});

test('envío de código: correo no habilitado (SMTP integrado) -> usar Google', () => {
  assert.equal(mensajeErrorEnvio(toApiError({ status: 400, name: 'AuthApiError', code: 'email_address_not_authorized', message: 'Email address "a@b.cl" not authorized' })), MSG_USA_GOOGLE);
  assert.equal(mensajeErrorEnvio(toApiError({ status: 500, name: 'AuthApiError', message: 'Error sending magic link email' })), MSG_USA_GOOGLE);
});

test('envío de código: otros errores siguen igual', () => {
  assert.equal(mensajeErrorEnvio(new ApiError('offline')), 'Sin conexión. Revisa tu internet.');
  assert.equal(mensajeErrorEnvio(new ApiError('auth')), 'Algo falló, intenta de nuevo.');
  assert.equal(mensajeErrorCodigo(new ApiError('auth')), 'Código incorrecto o vencido');
});

test('paso del código: copia genérica y hasta 10 dígitos', () => {
  const h = loginView({ step: 'codigo', email: 'a@b.cl' });
  assert.match(h, /Te enviamos un código a tu correo/);
  assert.match(h, /maxlength="10"/);
});

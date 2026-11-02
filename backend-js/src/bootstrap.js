import 'reflect-metadata'
import cookieParser from 'cookie-parser'
import express from 'express'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { config } from './config'
import { PrismaService } from './core/prisma.service'
import { normalizeInput, sessionMiddleware } from './core/session'
import { requestContext } from './core/request-context'
import { render, securityHeaders } from './core/http'

/** Bangun aplikasi Nest + middleware (dipakai main.js dan test). */
export async function createApp({ logger = ['error', 'warn'] } = {}) {
  // Body parser dipasang manual agar berjalan SEBELUM normalisasi input & CSRF.
  const app = await NestFactory.create(AppModule, { logger, bodyParser: false })
  const server = app.getHttpAdapter().getInstance()

  // Parser query bergaya Laravel/qs (ids[]=1&ids[]=2).
  server.set('query parser', 'extended')
  // Di belakang reverse proxy (Nginx/Cloudflare) agar req.ip dan HTTPS terdeteksi benar.
  server.set('trust proxy', config.app.trustedProxies === '*' ? true : config.app.trustedProxies.split(',').map((s) => s.trim()))
  server.disable('x-powered-by')

  app.enableCors({
    origin: config.cors.origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Requested-With', 'X-XSRF-TOKEN', 'Accept', 'Authorization'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  })

  const prisma = app.get(PrismaService)
  app.use(securityHeaders)
  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true, limit: '2mb' }))
  app.use(cookieParser())
  app.use(requestContext)
  // Sesi + CSRF hanya untuk API & endpoint cookie Sanctum. Webhook diverifikasi lewat tanda tangan.
  const session = sessionMiddleware(prisma)
  app.use(['/api', '/sanctum'], (req, res, next) => {
    normalizeInput(req, res, () => session(req, res, next))
  })
  // Error dari middleware (JSON rusak, CSRF 419) memakai format API yang sama dengan exception filter.
  app.use((error, req, res, _next) => {
    const { status, body, headers } = render(error, req)
    for (const [k, v] of Object.entries(headers ?? {})) res.setHeader(k, v)
    Promise.resolve(req.persistSession?.())
      .catch(() => {})
      .finally(() => res.status(status).json(body))
  })

  app.enableShutdownHooks()
  return app
}

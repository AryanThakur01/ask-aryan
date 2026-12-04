// Lambda entrypoint for the Ask Aryan API.
//
// Boots Nest ONCE per container and caches the serverless-express handler, so
// only cold starts pay the bootstrap cost — and the Postgres pool and Gemini
// client survive between invocations of a warm container.
//
// Every HTTP route is served by this single Lambda, fronted by a free Lambda
// Function URL. Global setup comes from bootstrap.ts, shared with main.ts.
//
// Deployed handler: dist/lambda.handler

import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import serverlessExpress from '@codegenie/serverless-express';
import express from 'express';
import type {
  LambdaFunctionURLEvent,
  LambdaFunctionURLHandler,
  LambdaFunctionURLResult,
} from 'aws-lambda';

import { AppModule } from './app.module';
import { configureApp } from './bootstrap';

let cachedHandler: LambdaFunctionURLHandler | undefined;

async function bootstrap(): Promise<LambdaFunctionURLHandler> {
  // Own the Express instance so it stays typed as `Express` (no `any` from
  // getInstance) and can be handed straight to serverless-express.
  const expressApp = express();
  const app = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp),
  );

  configureApp(app);

  await app.init(); // no listen() — Lambda has no long-lived port

  return serverlessExpress<LambdaFunctionURLEvent, LambdaFunctionURLResult>({
    app: expressApp,
  });
}

// NOTE: this handler declares only (event, context). AWS's Node.js 24 runtime
// rejects any handler whose arity is 3 as a deprecated callback-based handler
// (Runtime.CallbackHandlerDeprecated) — even when it's async and returns a
// Promise. serverless-express v5 is Promise-based and ignores the callback, so
// we pass a noop just to satisfy the aws-lambda Handler type at the call site.
export const handler: LambdaFunctionURLHandler = async (event, context) => {
  cachedHandler ??= await bootstrap();

  const result = await cachedHandler(event, context, () => {});
  if (result === undefined) {
    throw new Error('serverless-express returned no response');
  }
  return result;
};

import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ChatService } from './chat.service';
import { SAskDto, type AskResponse, type TAskDto } from './dto/ask.dto';

/**
 * `POST /api/v1/chat` — ask a question about Aryan.
 *
 * One endpoint, no session and no history: each question is answered from the
 * knowledge base alone. That keeps the API stateless, which is what lets it run
 * on a Lambda with no store behind it.
 *
 * The response is a single JSON body rather than a stream. A Lambda Function
 * URL only streams with RESPONSE_STREAM invoke mode and a streamified handler,
 * which serverless-express does not do, so streaming would need a second
 * handler. Flash-Lite over five short excerpts answers in a second or two, so
 * the whole response usually lands inside the budget a stream was meant to buy.
 */
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  // Nest answers a POST with 201 by default. Nothing is created here, so the
  // honest status is 200.
  @Post()
  @HttpCode(HttpStatus.OK)
  ask(
    @Body(new ZodValidationPipe(SAskDto)) askDto: TAskDto,
  ): Promise<AskResponse> {
    return this.chatService.ask(askDto.question);
  }
}

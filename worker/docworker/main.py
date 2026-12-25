"""BullMQ consumer (Python). The NestJS API enqueues; this worker processes."""
import asyncio
import logging
import signal

from bullmq import Worker

from . import config, ingestion, pipeline

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("worker")
NON_RETRYABLE = (ingestion.CorruptFileError, ingestion.UnsupportedFileError)


async def processor(job, token):
    data = job.data
    kind = data.get("type", "process")
    if kind == "revalidate":
        return await asyncio.to_thread(pipeline.revalidate_invoice, data["invoiceId"])
    if kind == "semantic_search":
        return await asyncio.to_thread(pipeline.semantic_search, data["q"], data.get("limit", 20))
    doc_id = data["documentId"]
    max_attempts = job.opts.get("attempts", 1) if isinstance(job.opts, dict) else getattr(job.opts, "attempts", 1)
    try:
        status = await asyncio.to_thread(pipeline.process_document, doc_id)
        log.info("document %s -> %s", doc_id, status)
        return {"status": status}
    except NON_RETRYABLE as e:  # permanent failure: do not retry
        log.warning("document %s permanently failed: %s", doc_id, e)
        await asyncio.to_thread(pipeline.mark_failed, doc_id, str(e))
        return {"status": "failed", "error": str(e)}
    except Exception as e:
        log.exception("document %s failed", doc_id)
        if job.attemptsMade + 1 >= max_attempts:
            await asyncio.to_thread(pipeline.mark_failed, doc_id, f"{type(e).__name__}: {e}")
            return {"status": "failed", "error": str(e)}
        raise  # BullMQ retries with backoff


async def main():
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for s in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(s, stop.set)
        except NotImplementedError:  # Windows
            pass
    worker = Worker(config.QUEUE_NAME, processor,
                    {"connection": {"host": config.REDIS_HOST, "port": config.REDIS_PORT}, "concurrency": 2})
    log.info("worker listening on queue '%s'", config.QUEUE_NAME)
    try:
        await stop.wait()
    except asyncio.CancelledError:
        pass
    await worker.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

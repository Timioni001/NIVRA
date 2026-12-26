"""Local CONNECT relay so Chromium can reach the internet through the egress proxy.

Chromium's own CONNECT requests are rejected by the egress proxy (ERR_TUNNEL_CONNECTION_FAILED)
while curl's identical CONNECT succeeds. This relay accepts Chromium's CONNECT on
127.0.0.1:18080, re-issues it to the egress proxy in curl's exact form, and then relays
bytes both ways. No TLS interception: the tunnel is end-to-end between Chromium and the
target, exactly as a normal forward proxy would do.
"""
import asyncio
import sys

UPSTREAM_HOST = "198.19.0.1"
UPSTREAM_PORT = 3128
LISTEN_HOST = "127.0.0.1"
LISTEN_PORT = 18080


async def relay(reader, writer):
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle(client_reader, client_writer):
    try:
        head = await client_reader.readuntil(b"\r\n\r\n")
    except Exception:
        client_writer.close()
        return
    lines = head.decode("latin-1").split("\r\n")
    method, target = lines[0].split(" ", 2)[:2]
    print(f"{method} {target}", flush=True)
    try:
        upstream_reader, upstream_writer = await asyncio.open_connection(UPSTREAM_HOST, UPSTREAM_PORT)
    except Exception as e:
        print(f"upstream connect failed: {e}", flush=True)
        client_writer.close()
        return
    if method.upper() == "CONNECT":
        req = f"CONNECT {target} HTTP/1.1\r\nHost: {target}\r\nProxy-Connection: Keep-Alive\r\n\r\n"
        upstream_writer.write(req.encode("latin-1"))
        await upstream_writer.drain()
        resp_head = await upstream_reader.readuntil(b"\r\n\r\n")
        print(f"upstream: {resp_head.decode('latin-1').splitlines()[0]}", flush=True)
        if b"200" not in resp_head.split(b"\r\n")[0]:
            client_writer.write(b"HTTP/1.1 502 Bad Gateway\r\n\r\n")
            await client_writer.drain()
            client_writer.close()
            upstream_writer.close()
            return
        client_writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        await client_writer.drain()
    else:
        # Plain HTTP: forward the request as-is (absolute URI) to the upstream proxy.
        upstream_writer.write(head)
        await upstream_writer.drain()
    await asyncio.gather(
        relay(client_reader, upstream_writer),
        relay(upstream_reader, client_writer),
    )


async def main():
    server = await asyncio.start_server(handle, LISTEN_HOST, LISTEN_PORT)
    print(f"relay listening on {LISTEN_HOST}:{LISTEN_PORT} -> {UPSTREAM_HOST}:{UPSTREAM_PORT}", flush=True)
    async with server:
        await server.serve_forever()


asyncio.run(main())

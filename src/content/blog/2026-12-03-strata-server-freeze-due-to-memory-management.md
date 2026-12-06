---
title: "My Local AI Server (Strata) froze with 11 GiB of RAM free"
description: "A single chat request with a few images took down my whole inference server. Why the memory graph looked fine, and the Docker memory limit that fixes it."
image: "2026-12-03-strata-title-memory-graph.png"
imageAlt: "Memory graph of the Strata server: flat, with a red swap band on top and about 11 GiB free, right up to the gap at the freeze"
timetoreadmins: 7
slug: "strata-server-freeze-due-to-memory-management"
date: "03.12.2026"
tags: ["strata", "docker", "linux", "local-ai", "ai-assisted"]
---

This week a single chat request with a few images took down my whole inference server. SSH stopped answering, every client timed out, and I had to press the reset button. Afterwards the logs were empty, and the memory graph showed about 11 GiB free right up to the last sample.

The machine is a Ryzen 5 5500 with 92 GB of RAM and an RTX 2080 Ti. It runs Strata, which serves the IQ3_S variant of the 125B-parameter Qwen3.8-Flash-Next model from a Docker Compose stack. I didn't expect this to work on this hardware at all, and it actually works surprisingly well (about 800 tokens per second for prompt processing and 65 tokens per second for generation).

## Why the graph looked fine

The odd part was the memory graph at the top of this post. It looked completely fine, flat right up to the gap. The red band on top is swap: a few GiB had been in use for hours, so that was nothing new either.

One caveat: Prometheus only takes a sample every 15 seconds, and once the machine stalled it got none at all, so a last spike in memory use may simply never have been recorded.

Still, what the graph did show was accurate. I just read it wrong. Two other panels told the real story: memory pressure jumped above 80%, and the CPU went to 91% kernel time on all 12 threads. The kernel was busy hunting for memory, and nothing else got to run.

![Memory pressure panel (pressure stall information) jumping above 80%](./images/2026-12-03-strata-pressure-stall-info.png)
![CPU panel showing 91% kernel time on all 12 threads](./images/2026-12-03-strata-cpu-kernel-time.png)

Three things came together:

### 1. The "cache" was not spare

About 27 GiB of that cache was the model's n-gram embedding table, which Strata had locked into RAM. `Mlocked` in `/proc/meminfo` showed 26.8 GiB, so my real headroom was 11 GiB, not 40.

> **The n-gram table** is a lookup table in which the model finds learned values for the last two or three tokens it has seen, and it only reads a handful of rows per token. The table is part of the model, not of Strata: the Qwen team designed it in, and most models don't have one.
>
> It exists so the model can know more about common phrases and patterns without getting slower: without the table, that knowledge would have to sit in the model's regular layers and cost computation on every token. A lookup costs almost nothing, and the table doesn't even need GPU memory.

### 2. Huge pages for the expert arena

Strata asks for huge pages for its 46 GiB expert arena. When the image request needed more memory, the kernel most likely stalled while trying to free and compact enough of it.

> **The arena** is the block of RAM where Strata keeps all of the model's expert weights, the largest part of the model. The GPU's 11 GB of VRAM only has room for a copy of the most-used experts. When a token needs one that isn't there, Strata either copies it to the GPU over PCIe or lets the CPU compute it straight from the arena.
>
> **Huge pages** are memory blocks of 2 MiB instead of the usual 4 KiB. They make access to large amounts of memory faster, but each one needs a contiguous free stretch of RAM, and the kernel has to shuffle other data around to create those.

### 3. No memory limit on the container

The container had no memory limit. That is Docker's default, so the container's problem became every process's problem, SSH included.

The kernel never got as far as killing anything, which is why the logs showed no out-of-memory error.

## The fix: give the container a ceiling

Four lines in the Compose file contain the damage:

```yaml
services:
  strata:
    mem_limit: 76g
    memswap_limit: 76g    # same value as mem_limit = no swap for this container
    cpuset: "1-5,7-11"    # leaves one physical core (threads 0 and 6) to the host
    oom_score_adj: 800    # if the kernel must kill something, pick this first
```

The first two lines matter most. With a limit, the kernel charges memory trouble to this container alone, so the rest of the host keeps running. The reserved core keeps SSH responsive even when Strata uses every thread it is allowed.

> **`oom_score_adj`** matters when the whole machine runs out of memory. The kernel then gives every process a score, roughly its share of the machine's memory on a scale up to 1000, and kills the one with the highest score. The setting, which ranges from -1000 to 1000, is added to that score. With 800 extra points Strata ends up on top even when it is using little memory, so the kernel picks it before SSH or the other containers.
>
> When the Strata container hits its own memory limit instead, the kernel only chooses among the processes inside that container, and the score plays no role.

## What happens at the limit now

The worst case is now a restarted container instead of a dead machine. If Strata reaches 76 GiB, the kernel first reclaims what it can inside the container and then kills a process in it. `restart: unless-stopped` brings it back, and the model reloads in a few minutes.

After the change I sent a request with a few images again. This time it simply went through, and I got the descriptions of the images back. It was noticeably slower, but it worked. I would rather have a slower response than a crash, I guess.

## Things that are easy to get wrong

### 1. The limit is a ceiling, not a reservation

The limit sets nothing aside, so the number has to leave room for everything else. Mine is total RAM minus 6 GiB for the other containers minus 8 GiB for the host, rounded down to 76 GiB.

Strata was using 78 GiB at the time, so I also had to shrink it: it now reads the n-gram table from disk instead of locking it into RAM. That cost about 100 tokens per second in prompt processing, which dropped from roughly 900 to 800, and nothing in generation.

### 2. Without the swap setting the limit is soft

`memswap_limit` means memory plus swap. Set it equal to `mem_limit` and the container gets no swap. Leave it out and the container can spill into swap and thrash instead of being stopped.

### 3. "Cache" is not always reclaimable

Pinned files still count as cache, but they cannot be dropped. Look at `MemAvailable` and `Mlocked` in `/proc/meminfo` before you decide how much headroom you have.

> **Cache** is spare RAM that Linux uses to keep copies of files it has read from disk, so the next read is fast. Normally it can drop these copies the moment a program needs the memory, which is why most graphs treat cache as almost free.
>
> **Pinning** a file means a program asks the kernel to keep that file in RAM no matter what.
>
> **`Mlocked`** shows how much memory is pinned this way, and **`MemAvailable`** is the kernel's own estimate of what is really free (an estimate because it can't know exactly how much cache it would get back without trying).

## Check that it took effect

Three commands show whether the limit is real:

```bash
cid=$(docker compose ps -q strata)
docker stats --no-stream "$cid"
docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' "$cid"
grep -E "MemAvailable|Mlocked" /proc/meminfo
```

The LIMIT column should show your value instead of the host's total. The two numbers from inspect should be equal, which means no swap. The last line tells you how much memory is free for real, and how much is pinned.

## What else I changed

Besides the limit, I also turned off swap on the host, stopped the kernel from compacting memory in the middle of a request, and added a killer that reacts to memory pressure. Those, and the rest of the setup around Strata, are material for later posts.

## Conclusion

The limit is the part that would have saved me the reset button. My recommendation: if you run something this memory-hungry in Docker, give the container a memory limit before you need it. And don't rely on the memory graph alone. Mine showed 11 GiB free right up to the freeze.

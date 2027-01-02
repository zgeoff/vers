# Bugsink with an R2 object-storage backend for uploaded files. Extends the
# pinned stock image with boto3 and our sourcemap-to-R2 wiring; upgrading Bugsink
# is still a tag bump on the FROM line. The base image's config template is kept
# as bugsink_conf_base so our bugsink_conf.py inherits it and overrides only the
# file object storage.
FROM bugsink/bugsink:2.6.3@sha256:d19378dc3ad8fac46b2d554019540e84d607c176b3e0774a10c55458f1288fa0

USER root

RUN pip install --no-cache-dir boto3==1.43.46

RUN cp /app/bugsink_conf.py /app/bugsink_conf_base.py
COPY apps/bugsink/r2_storage.py /app/r2_storage.py
COPY apps/bugsink/bugsink_conf.py /app/bugsink_conf.py
RUN chown bugsink /app/bugsink_conf_base.py /app/r2_storage.py /app/bugsink_conf.py

USER bugsink

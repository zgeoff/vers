# Bugsink with an R2 object-storage backend for uploaded files. Extends the
# stock image, pinned by tag and digest, with boto3 and our sourcemap-to-R2
# wiring; upgrading Bugsink is a bump of the tag and digest on the FROM line.
# The base image's config template is kept as bugsink_conf_base so our
# bugsink_conf.py inherits it and overrides only the file object storage.
FROM bugsink/bugsink:2.7.2@sha256:dc6a273822b8a82f36a51361c6a15b8f35861fa1418be5acd452c3ba893814b7

USER root

# Bugsink 2.7 uninstalls pip from its image, so bootstrap pip from the bundled
# ensurepip wheel for this one install and remove it again, leaving the runtime
# without pip as upstream ships it. pip install only warns when boto3's
# dependencies replace a version Bugsink pins, so pip check fails the build.
RUN python -m ensurepip \
  && python -m pip install --no-cache-dir boto3==1.45.0 botocore==1.45.0 \
  && python -m pip check \
  && python -m pip uninstall --yes pip

RUN cp /app/bugsink_conf.py /app/bugsink_conf_base.py
COPY apps/bugsink/r2_storage.py /app/r2_storage.py
COPY apps/bugsink/bugsink_conf.py /app/bugsink_conf.py
RUN chown bugsink /app/bugsink_conf_base.py /app/r2_storage.py /app/bugsink_conf.py

USER bugsink

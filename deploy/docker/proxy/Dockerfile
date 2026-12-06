# Stable branch; a bare "nginx" floats with mainline and a new major.
FROM nginx:1.30-alpine-slim
RUN apk upgrade --no-cache --ignore nginx && \
  echo 'events {}' > /tmp/start.conf && nginx -t -c /tmp/start.conf && rm /tmp/start.conf
COPY deploy/docker/proxy/nginx.conf /etc/nginx/nginx.conf

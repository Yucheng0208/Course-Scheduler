FROM scratch
ARG TARGETARCH
COPY paike-${TARGETARCH} /paike
COPY --chown=10001:10001 data /data
ENV PAIKE_DATA=/data TZ=Asia/Taipei
USER 10001:10001
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["/paike","-health"]
ENTRYPOINT ["/paike","-serve"]

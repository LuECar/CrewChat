#FROM: every Dockerfile starts with this. It means: start from an existing image instead of from nothing.

#node:22-alpine: the official Node.js version 22 image. Alpine is a tiny Linux distribution, so the image is about 50 MB instead of over 1 GB. Smaller means faster downloads and fewer security vulnerabilities.

#AS deps: gives this stage a name. We'll have two stages: this first one, deps, installs the dependencies, and a second, clean one runs the app. That's the "multi-stage build" from the requirements.

FROM node:22-alpine AS deps


#WORKDIR /app: creates a folder called /app inside the image and moves into it, like cd. Everything after this happens inside /app.
WORKDIR /app


#COPY package.json package-lock.json ./: copies only the two files that list the dependencies from your project into /app. The ./ means "here," the current folder.
COPY package.json package-lock.json ./


#RUN npm ci --omit=dev: RUN executes a command while the image is being built.
        #npm ci is like npm install, but strict: it installs the exact versions from package-lock.json, every time. That's what you want for builds, because the same lock file always gives the same result.

        #--omit=dev skips the testing tools (Jest and the rest). They aren't needed to run the app, so leaving them out keeps the image smaller and safer.
RUN npm ci --omit=dev


#Why copy only the package files first, not the whole project? This is layer caching, and interviewers love asking about it. 
#Docker saves the result of each step. On the next build, if a step's input hasn't changed, Docker reuses the saved result instead of redoing it. 
#Dependencies rarely change, but your code changes all the time. Copying the package files first means that when you edit code, Docker skips the slow npm ci and rebuilds in seconds.



#A second FROM starts a brand-new, empty image. Nothing from stage 1 comes along unless you explicitly copy it. That's the point: only what's needed ends up in the final image.
FROM node:22-alpine


#ENV NODE_ENV=production sets an environment variable inside the container. Many Node libraries, Express included, run faster and leak fewer error details when this is set.
ENV NODE_ENV=production


WORKDIR /app


#COPY --from=deps reaches into stage 1 (the one named deps) and copies just the installed node_modules from it.
#--chown=node:node makes the copied files owned by the user node instead of root. We need that for the next step, where the app stops running as root.
COPY --from=deps --chown=node:node /app/node_modules ./node_modules

#The last three COPY lines bring in only what the app needs to run: package.json, the src code and the public web files. No tests, no docs.
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public



# The app runs with plain `node`; npm isn't needed at runtime.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
           /usr/local/lib/node_modules/corepack /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg


USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1

CMD ["node", "src/server.js"]
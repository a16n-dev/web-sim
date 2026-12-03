# @a16n/web-sim

A React Native device simulator that runs in a Chrome tab: your app's real code on Vite and react-native-web, inside a
drawn iPhone or Android device.

```sh
pnpm dlx @a16n/web-sim dev       # in an Expo or React Native app: http://localhost:5310
pnpm dlx @a16n/web-sim doctor    # how each dependency runs in the simulator
pnpm dlx @a16n/web-sim --help
```

pnpm 11 and later ask before running a dependency's install script, and Vite brings esbuild, which has one. web-sim
doesn't need it to run; `--allow-build=esbuild` answers the question up front:

```sh
pnpm dlx --allow-build=esbuild @a16n/web-sim dev
```

Needs Node 22.18 or later. The app brings its own React, react-native-web and Expo; web-sim uses the app's copies.

See https://github.com/a16n-dev/web-sim for how it works, configuration, overrides and plugins.

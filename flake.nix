{
  description = "DotNib - 万年筆ニブ表現 × ドットグリッド幾何学模様ベクターエディタ";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      inherit (nixpkgs) lib;
      forAllSystems =
        f:
        lib.genAttrs [
          "x86_64-linux"
          "aarch64-linux"
          "aarch64-darwin"
        ] (system: f (mkProject nixpkgs.legacyPackages.${system}));

      mkProject =
        pkgs:
        let
          nodejs = pkgs.nodejs;

          # Vite を含む JS 依存一式。バージョンは package-lock.json が決め、Nix がビルドする。
          nodeModules = pkgs.importNpmLock.buildNodeModules {
            npmRoot = ./.;
            inherit nodejs;
          };

          src = lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.unions [
              ./src
              ./index.html
              ./package.json
              ./tsconfig.json
              ./vite.config.ts
            ];
          };

          # サンドボックス内で npm script を実行する derivation
          mkCheck =
            name: script: install:
            pkgs.runCommand "dotnib-${name}" { nativeBuildInputs = [ nodejs ]; } ''
              cp -r ${src}/. . && chmod -R u+w .
              ln -s ${nodeModules}/node_modules node_modules
              export HOME=$TMPDIR
              npm run ${script}
              ${install}
            '';

          enterRoot = ''
            cd "$(git rev-parse --show-toplevel)"
          '';

          # node_modules を Nix ストアへ向ける。実ディレクトリがあれば壊さずに中断する。
          linkNodeModules = ''
            if [ -e node_modules ] && [ ! -L node_modules ]; then
              echo "node_modules が実ディレクトリです。削除してから再実行してください。" >&2
              exit 1
            fi
            ln -sfn ${nodeModules}/node_modules node_modules
          '';

          mkApp =
            name: description: text:
            let
              app = pkgs.writeShellApplication {
                name = "dotnib-${name}";
                runtimeInputs = [
                  nodejs
                  pkgs.git
                ];
                text = enterRoot + text;
              };
            in
            {
              type = "app";
              program = lib.getExe app;
              meta = { inherit description; };
            };

          mkScriptApp =
            name: description: mkApp name description (linkNodeModules + ''exec npm run ${name} -- "$@"'');
        in
        {
          packages.default = mkCheck "dist" "build" "cp -r dist $out";

          checks = {
            typecheck = mkCheck "typecheck" "typecheck" "touch $out";
            test = mkCheck "test" "test" "touch $out";
            build = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
          };

          apps = rec {
            default = dev;
            dev = mkScriptApp "dev" "開発サーバーを起動";
            test = mkScriptApp "test" "Vitest で単体テストを実行";
            typecheck = mkScriptApp "typecheck" "TypeScript の型チェック";
            build = mkScriptApp "build" "プロダクションビルド";
            preview = mkScriptApp "preview" "ビルド結果をローカルで配信";
            # package.json / package-lock.json だけを更新する。実体は次回の nix run で Nix が用意する。
            npm = mkApp "npm" "依存関係の追加・更新（lock のみ）" ''
              export npm_config_package_lock_only=true
              exec npm "$@"
            '';
          }
          // lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            verify-ui = mkApp "verify-ui" "Chromium で UI シナリオを実行" ''
              export CHROMIUM=${lib.getExe pkgs.chromium}
              exec node .claude/skills/verify-ui/drive.mjs "$@"
            '';
          };

          devShells.default = pkgs.mkShell {
            packages = [ nodejs ];
            shellHook = ''
              ( ${enterRoot} ${linkNodeModules} )
              export PATH="$(git rev-parse --show-toplevel)/node_modules/.bin:$PATH"
            '';
          };

          formatter = pkgs.nixfmt;
        };
    in
    lib.genAttrs [ "packages" "checks" "apps" "devShells" "formatter" ] (
      attr: forAllSystems (project: project.${attr})
    );
}

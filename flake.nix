{
  description = "LiveCaption: Chrome tab captions and translation with a local ASR backend";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      eachSystem = f: nixpkgs.lib.genAttrs systems (system: f (import nixpkgs { inherit system; }));
    in {
      devShells = eachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.python312
            pkgs.uv
            pkgs.nodejs_24
            pkgs.ffmpeg
            pkgs.curl
            pkgs.jq
          ];
          shellHook = ''
            echo "backend: make backend   # http://127.0.0.1:8765"
            echo "tests:   make test"
            echo "ollama:  install separately from https://ollama.com"
          '';
        };
      });
    };
}

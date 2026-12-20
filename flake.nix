{
  description = "Property-law testing for Effect Schema: generated codec laws, the Vite law plugin, schema discovery and recursion budgets.";

  nixConfig = {
    extra-substituters = "https://nix.systemfsoftware.com";
    extra-trusted-public-keys = "nix-cache-1:wXA8I4DayNW9q6enUyQA/P/nT38pGSTLt374t3gsn7M=";
  };

  inputs = {
    core.url = "github:systemfsoftware/systemfsoftware/bf799db866a9ea342c1053499abc997e17fe55a8";
    nixpkgs.follows = "core/nixpkgs";
    pnpm-release-management.url = "github:systemfsoftware/pnpm-release-management";
    dprint.url = "github:systemfsoftware/dprint";
  };

  outputs = { self, nixpkgs, core, pnpm-release-management, dprint }:
    let
      lib = nixpkgs.lib;
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});

      # This repository's own public packages, as tarballs downstream flakes consume the same way.
      workspaceOf = pkgs:
        pnpm-release-management.lib.mkPnpmWorkspacePackages {
          inherit pkgs;
          src = self;
          pname = "effect-schema-law";
          pnpm = pkgs.pnpm_12;
        };
    in
    {
      packages = forEachSystem workspaceOf;

      devShells = forEachSystem (pkgs: {
        default = pkgs.mkShell {
          packages = [
            dprint.packages.${pkgs.stdenv.hostPlatform.system}.default
            pkgs.nodejs_26
            pkgs.pnpm_12
          ];
        };
      });
    };
}

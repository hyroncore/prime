FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS base
WORKDIR /app
# Render provides PORT environment variable, default to 8080
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

FROM node:22-bookworm-slim AS frontend-build
WORKDIR /src/prime-web
COPY ["prime-web/package.json", "prime-web/package-lock.json", "./"]
RUN npm ci
COPY ["prime-web/", "./"]
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["Prime.Api/Prime.Api.csproj", "Prime.Api/"]
RUN dotnet restore "Prime.Api/Prime.Api.csproj"
COPY . .
WORKDIR "/src/Prime.Api"
RUN dotnet build "Prime.Api.csproj" -c Release -o /app/build

# Copy frontend build to a location accessible by publish stage
COPY --from=frontend-build /src/prime-web/dist /app/frontend-dist

FROM build AS publish
WORKDIR /src/Prime.Api
RUN dotnet publish "Prime.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

FROM base AS final
WORKDIR /app
COPY --from=publish /app/publish .
# Copy frontend build to wwwroot
COPY --from=build /app/frontend-dist ./wwwroot
ENV ASPNETCORE_URLS=http://+:${PORT:-8080}
ENV ASPNETCORE_ENVIRONMENT=Production
ENTRYPOINT ["dotnet", "Prime.Api.dll"]
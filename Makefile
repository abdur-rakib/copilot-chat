.PHONY: help install dev build start lint test test-unit test-e2e docker-build docker-up docker-down clean

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install

dev: ## Start development server
	npm run dev

build: ## Build for production
	npm run build

start: ## Start production server
	npm start

lint: ## Run linter
	npm run lint

test: test-unit ## Run all tests

test-unit: ## Run unit tests
	npm run test

test-unit-watch: ## Run unit tests in watch mode
	npm run test:watch

test-e2e: ## Run end-to-end tests
	npx playwright test

test-e2e-ui: ## Run e2e tests with UI
	npx playwright test --ui

docker-build: ## Build Docker image
	docker compose build

docker-up: ## Start with Docker Compose
	docker compose up -d

docker-down: ## Stop Docker Compose
	docker compose down

docker-logs: ## View Docker logs
	docker compose logs -f

clean: ## Remove build artifacts
	rm -rf .next node_modules playwright-report test-results

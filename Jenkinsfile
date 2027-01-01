pipeline {
  agent any

  environment {
    DOCKERHUB_USER = 'nquocnhu95it'
    DOCKERHUB_BACKEND_REPO = 'booking-backend'
    DOCKERHUB_FRONTEND_REPO = 'booking-frontend'
    KEEP_IMAGE_VERSIONS = '3'
    SEED_ADMIN_EMAIL = 'admin@booking.local'
  }

  parameters {
    booleanParam(
      name: 'SEED_DATA',
      defaultValue: false,
      description: 'Run the backend master-data seed after deploying (fresh database or intentional reseed; overwrites master data from seed-data.json).'
    )
    booleanParam(
      name: 'RESET_DATABASE',
      defaultValue: false,
      description: 'TEMP: wipe and recreate the database before migrate/seed. Use only when you intentionally want a fresh database.'
    )
  }

  options {
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    disableConcurrentBuilds()
    timeout(time: 60, unit: 'MINUTES')
  }

  stages {
    stage('Configure webhook') {
      steps {
        withCredentials([
          string(credentialsId: 'booking-webhook-token', variable: 'WEBHOOK_TOKEN')
        ]) {
          script {
            def token = (env.WEBHOOK_TOKEN ?: '').trim()
            if (token) {
              properties([
                pipelineTriggers([[
                  $class: 'GenericTrigger',
                  genericVariables: [
                    [key: 'ref', value: '$.ref'],
                    [key: 'repo', value: '$.repository.full_name']
                  ],
                  token: token,
                  tokenCredentialId: '',
                  causeString: 'Triggered by GitHub push',
                  printContributedVariables: true,
                  printPostContent: false,
                  silentResponse: false,
                  regexpFilterText: '$repo:$ref',
                  regexpFilterExpression: '^quocnhu/bookingapplication:refs/heads/main$'
                ]])
              ])
            } else {
              echo 'booking-webhook-token is empty; webhook trigger not configured.'
            }
          }
        }
      }
    }

    stage('Checkout') {
      steps {
        cleanWs()
        checkout scm
      }
    }

    stage('Test backend') {
      steps {
        sh './scripts/ci/test.sh backend'
      }
    }

    stage('Test frontend') {
      steps {
        sh './scripts/ci/test.sh frontend'
      }
    }

    stage('Build backend image') {
      steps {
        sh './scripts/ci/build.sh backend'
      }
    }

    stage('Build frontend image') {
      steps {
        sh './scripts/ci/build.sh frontend'
      }
    }

    stage('Push images') {
      steps {
        withCredentials([
          string(credentialsId: 'dockerhub-token', variable: 'DOCKERHUB_TOKEN')
        ]) {
          sh './scripts/ci/push.sh backend'
          sh './scripts/ci/push.sh frontend'
        }
      }
    }

    stage('Prepare runtime secrets') {
      steps {
        withCredentials([
          file(credentialsId: 'booking-backend-env', variable: 'BACKEND_ENV_FILE'),
          file(credentialsId: 'booking-google-service-account', variable: 'GOOGLE_SA_FILE')
        ]) {
          sh './scripts/ci/prepare-secrets.sh backend'
        }
      }
    }

    stage('Reset database (TEMP)') {
      when {
        expression { params.RESET_DATABASE }
      }
      steps {
        sh '''
          VERSION="build-${BUILD_NUMBER:-local}"
          export BACKEND_IMAGE="${DOCKERHUB_USER}/${DOCKERHUB_BACKEND_REPO}:${VERSION}"
          docker compose -f compose.yaml run --rm --no-deps backend \
            node -r dotenv/config -e \
            "const {execFileSync}=require('child_process');execFileSync('npx',['prisma','migrate','reset','--force','--skip-seed'],{stdio:'inherit'});"
        '''
      }
    }

    stage('Migrate database') {
      steps {
        sh './scripts/ci/migrate.sh'
      }
    }

    stage('Deploy application') {
      steps {
        sh './scripts/ci/deploy.sh'
      }
    }

    stage('Seed database') {
      when {
        expression { params.SEED_DATA }
      }
      steps {
        withCredentials([
          string(credentialsId: 'booking-seed-admin-password', variable: 'SEED_ADMIN_PASSWORD')
        ]) {
          sh './scripts/ci/seed.sh'
        }
      }
    }

    stage('Smoke test') {
      steps {
        sh './scripts/ci/smoke-test.sh all'
      }
    }

    stage('Retain image versions') {
      steps {
        withCredentials([
          string(credentialsId: 'dockerhub-token', variable: 'DOCKERHUB_TOKEN')
        ]) {
          sh './scripts/ci/retention.sh all'
        }
      }
    }
  }

  post {
    always {
      echo "${env.JOB_NAME} #${env.BUILD_NUMBER} finished: ${currentBuild.currentResult}"
    }
    failure {
      echo 'Application pipeline failed. The previous containers remain running unless the deploy stage completed.'
    }
  }
}
